
import pytest

import app.services.sarvam_client as sarvam_client


def test_sarvam_client_rejects_missing_api_key(monkeypatch):
    sarvam_client.get_sarvam_client.cache_clear()

    monkeypatch.setattr(
        sarvam_client,
        "SARVAM_API_KEY",
        None,
    )

    with pytest.raises(RuntimeError, match="SARVAM_API_KEY is missing"):
        sarvam_client.get_sarvam_client()

    sarvam_client.get_sarvam_client.cache_clear()


def test_sarvam_client_initializes_successfully(monkeypatch):
    sarvam_client.get_sarvam_client.cache_clear()

    initialized = {}

    class FakeSarvamAI:
        def __init__(self, api_subscription_key):
            initialized["api_key"] = api_subscription_key

    monkeypatch.setattr(
        sarvam_client,
        "SARVAM_API_KEY",
        "test-api-key",
    )

    monkeypatch.setattr(
        sarvam_client,
        "SarvamAI",
        FakeSarvamAI,
    )

    try:
        client = sarvam_client.get_sarvam_client()

        assert isinstance(client, FakeSarvamAI)
        assert initialized["api_key"] == "test-api-key"

    finally:
        sarvam_client.get_sarvam_client.cache_clear()


def test_sarvam_client_reuses_cached_client(monkeypatch):
    sarvam_client.get_sarvam_client.cache_clear()

    initialization_count = {"count": 0}

    class FakeSarvamAI:
        def __init__(self, api_subscription_key):
            initialization_count["count"] += 1

    monkeypatch.setattr(
        sarvam_client,
        "SARVAM_API_KEY",
        "test-api-key",
    )

    monkeypatch.setattr(
        sarvam_client,
        "SarvamAI",
        FakeSarvamAI,
    )

    try:
        first_client = sarvam_client.get_sarvam_client()
        second_client = sarvam_client.get_sarvam_client()

        assert first_client is second_client
        assert initialization_count["count"] == 1

    finally:
        sarvam_client.get_sarvam_client.cache_clear()
