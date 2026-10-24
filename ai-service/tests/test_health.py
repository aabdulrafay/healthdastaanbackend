from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_check():
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert "version" in data
    assert "llm_model" in data


def test_stub_endpoints_return_501():
    crisis_res = client.post("/v1/crisis-check")
    assert crisis_res.status_code == 501
    assert crisis_res.json()["errorCode"] == "NOT_IMPLEMENTED"

    intake_res = client.post("/v1/intake")
    assert intake_res.status_code == 501
    assert intake_res.json()["errorCode"] == "NOT_IMPLEMENTED"

    recommend_res = client.post("/v1/recommend")
    assert recommend_res.status_code == 501
    assert recommend_res.json()["errorCode"] == "NOT_IMPLEMENTED"
