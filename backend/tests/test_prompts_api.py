"""The prompt settings page reads and writes every prompt the backend has."""

from __future__ import annotations

from app.prompts import DEFAULT_PROMPTS, PROMPT_TYPES


def test_every_prompt_type_can_be_listed_and_edited(client, monkeypatch):
    monkeypatch.setenv("PROMPT_CONFIG_ENABLED", "true")

    response = client.get("/api/v1/prompts")
    assert response.status_code == 200
    body = response.json()
    assert [p["promptType"] for p in body["prompts"]] == list(PROMPT_TYPES)
    assert "comparison" in body["allowedVariables"]

    for prompt_type in PROMPT_TYPES:
        text = DEFAULT_PROMPTS[prompt_type] + " Changed."
        url = f"/api/v1/prompts/{prompt_type}"
        assert client.put(url, json={"templateText": text}).status_code == 200
        assert client.get(url).json()["templateText"] == text
