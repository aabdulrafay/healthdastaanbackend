# mySeha — Flutter Mobile App Backend Integration Plan

A complete, step-by-step implementation plan and developer guide for connecting the **mySeha Flutter mobile application** to the Node.js/Express backend APIs hosted on Railway.

---

## 🏗️ 1. Flutter Architecture & Network Configuration

### Recommended Flutter Packages
Add these dependencies to your Flutter `pubspec.yaml`:
```yaml
dependencies:
  flutter:
    sdk: flutter
  http: ^1.2.0                # or dio: ^5.4.0
  flutter_secure_storage: ^9.0.0 # Encrypted storage for JWT tokens
  provider: ^6.1.1            # State management (or riverpod / flutter_bloc)
```

### Server Base URL Configuration
- **Android Emulator**: `http://10.0.2.2:8081`
- **iOS Simulator**: `http://localhost:8081`
- **Physical Device (Local Network)**: `http://<YOUR_LOCAL_IP>:8081`
- **Railway Production Server**: `https://<YOUR_RAILWAY_APP_NAME>.up.railway.app`

---

## 🔐 2. Authentication & Secure Storage Layer

### JWT Token Management & Auto-Refresh Flow

```
+------------------+         Request + Bearer Token         +-------------------+
|                  | -------------------------------------> |                   |
|                  |                                        |                   |
|                  | <------------------------------------- |                   |
|  Flutter App     |         HTTP 401 (Expired Token)       |  mySeha Backend   |
|                  |                                        |  (Railway)        |
|                  | ------- POST /auth/refresh -----------> |                   |
|                  |         { refreshToken }               |                   |
|                  |                                        |                   |
|                  | <------ { accessToken } -------------- |                   |
+------------------+                                        +-------------------+
```

### Complete Flutter `ApiClient` & `AuthRepository` Code Snippet

Save this as `lib/services/api_client.dart` in your Flutter project:

```dart
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class ApiClient {
  static const String baseUrl = 'https://myseha-backend.up.railway.app'; // Or http://10.0.2.2:8081
  final _storage = const FlutterSecureStorage();

  // Read Access Token
  Future<String?> getAccessToken() async {
    return await _storage.read(key: 'accessToken');
  }

  // Save Tokens
  Future<void> saveTokens(String accessToken, String refreshToken) async {
    await _storage.write(key: 'accessToken', value: accessToken);
    await _storage.write(key: 'refreshToken', value: refreshToken);
  }

  // Clear Tokens on Logout
  Future<void> clearTokens() async {
    await _storage.deleteAll();
  }

  // Authenticated GET Request with Auto-Refresh
  Future<http.Response> get(String endpoint) async {
    String? token = await getAccessToken();
    var response = await http.get(
      Uri.parse('$baseUrl$endpoint'),
      headers: {
        'Authorization': 'Bearer $token',
        'Content-Type': 'application/json',
      },
    );

    // Auto Refresh on 401
    if (response.statusCode == 401) {
      bool refreshed = await _refreshAccessToken();
      if (refreshed) {
        token = await getAccessToken();
        response = await http.get(
          Uri.parse('$baseUrl$endpoint'),
          headers: {
            'Authorization': 'Bearer $token',
            'Content-Type': 'application/json',
          },
        );
      }
    }
    return response;
  }

  // Authenticated POST Request with Auto-Refresh
  Future<http.Response> post(String endpoint, Map<String, dynamic> body) async {
    String? token = await getAccessToken();
    var response = await http.post(
      Uri.parse('$baseUrl$endpoint'),
      headers: {
        'Authorization': 'Bearer $token',
        'Content-Type': 'application/json',
      },
      body: jsonEncode(body),
    );

    if (response.statusCode == 401 && !endpoint.startsWith('/auth')) {
      bool refreshed = await _refreshAccessToken();
      if (refreshed) {
        token = await getAccessToken();
        response = await http.post(
          Uri.parse('$baseUrl$endpoint'),
          headers: {
            'Authorization': 'Bearer $token',
            'Content-Type': 'application/json',
          },
          body: jsonEncode(body),
        );
      }
    }
    return response;
  }

  // Private Token Refresh Method
  Future<bool> _refreshAccessToken() async {
    try {
      String? refreshToken = await _storage.read(key: 'refreshToken');
      if (refreshToken == null) return false;

      final res = await http.post(
        Uri.parse('$baseUrl/auth/refresh'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'refreshToken': refreshToken}),
      );

      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        await _storage.write(key: 'accessToken', value: data['accessToken']);
        return true;
      }
    } catch (_) {}
    await clearTokens();
    return false;
  }
}
```

---

## 📱 3. Screen-by-Screen API Integration Mapping

---

### Screen 1: Splash & Authentication (Login / Register)

#### A. Registration Flow (CNIC FHIR Matching)
- **API Endpoint**: `POST /auth/register`
- **Flutter Action**: Form submission on Register screen
- **Request Body**:
  ```json
  {
    "phone": "+923001234567",
    "email": "user@example.com",
    "password": "Password123!",
    "cnic": "35202-1234567-1",
    "firstName": "Ahmed",
    "lastName": "Al-Rashid"
  }
  ```
- **Flutter Handling**: Save returned `userId` and `patientId`. Navigate to OTP verification screen.

#### B. Verify OTP Flow
- **API Endpoint**: `POST /auth/verify-otp`
- **Request Body**: `{"userId": "<userId>", "code": "123456", "channel": "phone"}`
- **Flutter Handling**: Update UI state to show phone verified.

#### C. Login Flow
- **API Endpoint**: `POST /auth/login`
- **Request Body**: `{"phone": "+923001234567", "password": "Password123!"}`
- **Flutter Handling**:
  - Call `apiClient.saveTokens(data['accessToken'], data['refreshToken'])`.
  - Navigate to **Home Dashboard Screen**.

#### D. Logout Flow
- **API Endpoint**: `POST /auth/logout`
- **Request Body**: `{"refreshToken": "<refreshToken>"}`
- **Flutter Handling**: Call `apiClient.clearTokens()`. Navigate back to Login Screen.

---

### Screen 2: Dashboard / Home

- **API Endpoint**: `GET /api/dashboard`
- **Flutter Widget**: `HomeScreen`
- **Response Mapping**:
  - `data['patient']['firstName']`: User header greeting ("Good morning, Ahmed")
  - `data['nextAppointment']`: Next Appointment card ("Mon 7 Jul · 10:30")
  - `data['activeMedsCount']`: Summary badge ("3 active medications")
  - `data['vitals']`: Heart Rate, BP, Weight, Glucose tiles
  - `data['moodToday']`: Today's selected mood emoji check-in

---

### Screen 3: Health Vault

- **API Endpoints**:
  - `GET /api/vault/summary`: Grid counts (Medical history, Meds, Allergies, Vaccines, Procedures, Documents)
  - `GET /api/vault/emergency`: Offline/Online ICE Emergency Profile Card (Blood type O+, Penicillin allergy, Hypertension, Emergency contacts)
  - `GET /api/vault/medical-history`: Diagnoses list (`conditions`)
  - `GET /api/vault/allergies`: Allergies list
  - `GET /api/vault/vaccinations`: Immunization list
  - `GET /api/vault/procedures`: Surgery/Procedure history

---

### Screen 4: Vitals & Biometrics Tracker

- **API Endpoints**:
  - `GET /api/vitals?period=7d|30d|3m`: Time-series data points for charts (Heart Rate bpm, Blood Pressure mmHg, Weight kg, Glucose mmol/L)
  - `POST /api/vitals`: "+ Log" vital reading dialog submission
- **Request Body for Log Vital**:
  ```json
  {
    "category": "vital-signs",
    "code": "8480-6",
    "displayName": "Blood Pressure",
    "valueQuantity": 138,
    "valueUnit": "mmHg",
    "valueString": "138/88"
  }
  ```

---

### Screen 5: Scan & Upload Documents

- **API Endpoints**:
  - `POST /api/documents/upload`: Camera scan / PDF upload metadata & OCR extracted JSON
  - `GET /api/documents`: Document list view
  - `POST /api/documents/ocr/review`: "Review & Confirm" extracted document data
- **Request Body for OCR Review**:
  ```json
  {
    "documentId": "<document_uuid>",
    "status": "confirmed",
    "updatedExtractedData": { "medication": "Amlodipine 5mg", "dosage": "Once daily" }
  }
  ```

---

### Screen 6: Medications & Adherence

- **API Endpoints**:
  - `GET /api/medications`: Active medications list, today's schedule, and 7-day adherence compliance % (`data['compliancePercentage']`)
  - `POST /api/medications/log`: Mark dose as "Taken", "Missed", or "Dismissed"
  - `POST /api/medications`: "+ Add" new prescription
- **Request Body for Log Dose**:
  ```json
  {
    "medicationRequestId": "<medication_uuid>",
    "status": "taken",
    "doseGiven": "5mg"
  }
  ```

---

### Screen 7: Mood & Mental Health

- **API Endpoints**:
  - `POST /api/mood`: Daily check-in emoji rating (1-5) and tags (Calm, Anxious, etc.)
  - `GET /api/mood/history`: Mood calendar weekly history
  - `GET /api/mental-health/screenings`: Fetch PHQ-9 & GAD-7 item definitions and past scores
  - `POST /api/mental-health/screenings`: Submit completed PHQ-9 or GAD-7 answers
- **Request Body for Screening Submission**:
  ```json
  {
    "questionnaireCode": "PHQ-9",
    "answers": { "q1": 1, "q2": 0, "q3": 1, "q4": 1, "q5": 0, "q6": 0, "q7": 0, "q8": 0, "q9": 0 }
  }
  ```

---

### Screen 8: Reminders & Alerts

- **API Endpoints**:
  - `GET /api/reminders`: Today's scheduled reminders list and active clinical safety alerts (e.g., BP trending high nudge)
  - `POST /api/reminders`: Create custom reminder task
  - `POST /api/reminders/:id/status`: Mark reminder completed (`"status": "completed"`)

---

### Screen 9: Lifestyle & Activity

- **API Endpoints**:
  - `GET /api/lifestyle`: Steps count (7,432 / 10k), calories (1,640 / 2,000), sleep hours (6.8h), water (1.8L), macro breakdown (protein, carbs, fats)
  - `POST /api/lifestyle/log`: Log steps, nutrition, sleep, or water intake

---

### Screen 10: Profile, Consent & Audit Log

- **API Endpoints**:
  - `GET /api/profile`: Personal details, emergency contacts, insurance policy card, active consent links
  - `POST /api/profile/consents`: Link new clinic / grant consent
  - `POST /api/profile/consents/:id/revoke`: Revoke clinic consent
  - `GET /api/profile/audit-log`: Security audit trail

---

## 🛠️ 4. Dart Data Model Example

Here is a ready-to-use Dart model class for **Vitals / Observations**:

```dart
class ObservationModel {
  final String id;
  final String category;
  final String code;
  final String displayName;
  final double? valueQuantity;
  final String? valueUnit;
  final String? valueString;
  final DateTime effectiveDatetime;

  ObservationModel({
    required this.id,
    required this.category,
    required this.code,
    required this.displayName,
    this.valueQuantity,
    this.valueUnit,
    this.valueString,
    required this.effectiveDatetime,
  });

  factory ObservationModel.fromJson(Map<String, dynamic> json) {
    return ObservationModel(
      id: json['id'] ?? '',
      category: json['category'] ?? '',
      code: json['code'] ?? '',
      displayName: json['display_name'] ?? '',
      valueQuantity: json['value_quantity'] != null
          ? double.tryParse(json['value_quantity'].toString())
          : null,
      valueUnit: json['value_unit'],
      valueString: json['value_string'],
      effectiveDatetime: DateTime.parse(json['effective_datetime']),
    );
  }
}
```

---

## 🎯 5. Quick Verification Steps

1. Start local backend server (`npm run dev`) or connect to Railway (`https://myseha-backend.up.railway.app`).
2. Run Flutter app and perform **Register Flow** with CNIC `35202-1234567-1`.
3. Verify tokens are saved into `flutter_secure_storage`.
4. Fetch `GET /api/dashboard` and bind responses to your Flutter Dashboard UI widgets.
