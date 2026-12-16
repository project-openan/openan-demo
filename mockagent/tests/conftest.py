# -*- coding: utf-8 -*-
"""共享 fixture：隔离的临时数据库 + 真实登录态（不 mock 业务代码，只隔离副作用）。"""
import pytest
from fastapi.testclient import TestClient

TEST_ADMIN_PASSWORD = "test-admin-pass"


@pytest.fixture()
def app(tmp_path, monkeypatch):
    """每个测试独立 SQLite + 固定管理员密码（bootstrap 会用它创建 admin 用户）。"""
    monkeypatch.setenv("MOCK_AGENT_DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setenv("MOCK_AGENT_ADMIN_PASSWORD", TEST_ADMIN_PASSWORD)
    monkeypatch.setenv("MOCK_AGENT_JWT_SECRET", "fixture-only-64-byte-test-key-" * 3)
    from mockagent_engine.main import create_app

    return create_app()


@pytest.fixture()
def client(app):
    return TestClient(app, raise_server_exceptions=False)


@pytest.fixture()
def admin_password():
    return TEST_ADMIN_PASSWORD


@pytest.fixture()
def auth_headers(client, admin_password):
    """走真实 /auth/login 拿 token（同时覆盖登录链路）。"""
    resp = client.post("/api/v1/auth/login", json={"username": "admin", "password": admin_password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['token']}"}


@pytest.fixture()
def user_headers(client, auth_headers):
    resp = client.post(
        "/api/v1/users",
        json={"username": "plain-user", "password": "plain-pass-01", "role": "user"},
        headers=auth_headers,
    )
    assert resp.status_code == 201, resp.text
    login = client.post("/api/v1/auth/login", json={"username": "plain-user", "password": "plain-pass-01"})
    assert login.status_code == 200, login.text
    return {"Authorization": f"Bearer {login.json()['token']}"}
