"""More edge cases of Add LLM / Edit: URL shapes, limits, repeats, unknown fields, and what must not change."""

import pytest

from tests.test_setup import SECRET, U3, listing, model, models_of, new_provider, provider_rows, setup, stub


@pytest.mark.parametrize(
    "url",
    [
        "https://api.example.com/v1?key=1",
        "https://api.example.com/v1#frag",
        "https://api.example.com/v1;x=1",
        "https://api.exa mple.com/v1",
        "https://api.example.com/v 1",
        "https://",
        "https:///v1",
        "https:// api.example.com",
    ],
)
def test_urls_with_a_query_a_fragment_or_spaces_are_refused(world, monkeypatch, url):
    calls = stub(monkeypatch, codes={"m"})
    assert setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m", url)]}).status_code == 422
    assert calls == []


def test_the_scheme_and_host_are_written_in_lower_case(world, monkeypatch):
    calls = stub(monkeypatch, codes={"m", "n"})
    r = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m", "HTTPS://API.Example.COM/V1/"), model("n", "https://api.example.com/V1")]})
    pid = r.json()["provider"]["id"]
    # the host is folded, the path keeps its case, and both rows are the same URL, so there is one call
    assert models_of(world, pid) == [("m", "https://api.example.com/V1"), ("n", "https://api.example.com/V1")]
    assert len(calls) == 1


def test_a_url_that_differs_only_in_host_case_counts_as_the_same_model(world, monkeypatch):
    stub(monkeypatch, codes={"m"})
    body = {"provider": new_provider(), "api_key": SECRET, "models": [model("m", "https://API.example.com/v1"), model("m", "https://api.example.com/v1/")]}
    assert setup(world, body).status_code == 422  # one model twice at one URL


def test_a_url_with_a_port_is_accepted(world, monkeypatch):
    calls = stub(monkeypatch, codes={"m"})
    r = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m", "https://api.example.com:8443/v1")]})
    assert r.json()["saved"] is True and calls[0][1] == "https://api.example.com:8443/v1"


def test_a_very_long_url_is_refused(world, monkeypatch):
    stub(monkeypatch, codes={"m"})
    assert setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m", "https://api.example.com/" + "a" * 600)]}).status_code == 422


def test_model_codes_with_slashes_colons_and_dots_are_fine(world, monkeypatch):
    codes = {"meta-llama/llama-3.1-70b-instruct", "anthropic/claude-3.5-sonnet:beta", "gpt-4o-2024-08-06"}
    stub(monkeypatch, codes=codes)
    r = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model(c) for c in sorted(codes)]})
    assert sorted(r.json()["saved_model_codes"]) == sorted(codes)


def test_model_codes_with_spaces_or_empty_are_refused(world, monkeypatch):
    stub(monkeypatch)
    for bad in ("two words", "", " "):
        assert setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model(bad)]}).status_code == 422, repr(bad)


def test_model_codes_are_case_sensitive(world, monkeypatch):
    stub(monkeypatch, codes={"GPT-4o"})
    r = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("gpt-4o"), model("GPT-4o")]})
    assert r.json()["saved_model_codes"] == ["GPT-4o"] and r.json()["rejected"][0]["model_code"] == "gpt-4o"


def test_an_empty_display_name_is_refused_by_the_server(world, monkeypatch):
    stub(monkeypatch, codes={"m"})
    blank = {**model("m"), "display_name": ""}  # the helper would fill an empty name with the code, so build it by hand
    assert setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [blank]}).status_code == 422


def test_a_model_can_be_added_switched_off(world, monkeypatch):
    stub(monkeypatch, codes={"m"})
    r = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m", is_active=False)]})
    assert r.json()["models"][0]["is_active"] is False


def test_more_than_100_models_in_one_request_is_refused(world, monkeypatch):
    calls = stub(monkeypatch, codes={"m" + str(i) for i in range(101)})
    body = {"provider": new_provider(), "api_key": SECRET, "models": [model("m" + str(i)) for i in range(101)]}
    assert setup(world, body).status_code == 422 and calls == []


def test_100_models_at_one_url_are_one_call(world, monkeypatch):
    calls = stub(monkeypatch, codes={"m" + str(i) for i in range(100)})
    r = setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m" + str(i)) for i in range(100)]})
    assert len(r.json()["saved_model_codes"]) == 100 and len(calls) == 1


def test_more_than_ten_different_urls_in_one_request_is_refused(world, monkeypatch):
    calls = stub(monkeypatch, codes={"m"})
    models = [model("m", "https://host" + str(i) + ".example.com/v1") for i in range(11)]
    assert setup(world, {"provider": new_provider(), "api_key": SECRET, "models": models}).status_code == 422 and calls == []
    assert setup(world, {"provider": new_provider(), "api_key": SECRET, "models": models[:10]}).status_code == 200


def test_unknown_fields_are_refused(world, monkeypatch):
    stub(monkeypatch, codes={"m"})
    body = {"provider": new_provider(), "api_key": SECRET, "models": [model("m")], "is_admin": True}
    assert setup(world, body).status_code == 422
    assert setup(world, {"provider": new_provider(), "api_key": SECRET, "models": [model("m", surprise=1)]}).status_code == 422


def test_a_model_id_for_a_new_provider_is_refused(world, monkeypatch):
    stub(monkeypatch, codes={"m"})
    body = {"provider": new_provider(), "api_key": SECRET, "models": [model("m", model_id="00000000-0000-0000-0000-000000000001")]}
    assert setup(world, body).status_code == 422


def test_an_unknown_provider_id_is_404(world, monkeypatch):
    stub(monkeypatch, codes={"m"})
    assert setup(world, {"provider_id": "00000000-0000-0000-0000-000000000001", "api_key": SECRET, "models": [model("m")]}).status_code == 404


def test_a_provider_that_was_deleted_cannot_be_edited(world, monkeypatch):
    world.activate_provider()
    world.client.delete("/api/llm/providers/" + str(world.provider), params={"confirm": "OpenAI"})
    stub(monkeypatch, codes={"m"})
    assert setup(world, {"provider_id": str(world.provider), "api_key": SECRET, "models": [model("m")]}).status_code == 404


def test_saving_the_same_new_provider_twice_is_a_conflict(world, monkeypatch):
    stub(monkeypatch, codes={"m"})
    body = {"provider": new_provider(), "api_key": SECRET, "models": [model("m")]}
    assert setup(world, body).status_code == 200
    again = setup(world, body)
    assert again.status_code == 409 and len(provider_rows(world)) == 1


def test_a_second_save_with_the_same_model_reports_it_as_already_there(world, monkeypatch):
    world.activate_provider()
    stub(monkeypatch, codes={"m"})
    assert setup(world, {"provider_id": str(world.provider), "models": [model("m")]}).json()["saved_model_codes"] == ["m"]
    again = setup(world, {"provider_id": str(world.provider), "models": [model("m")]}).json()
    assert again["saved_model_codes"] == [] and again["rejected"][0]["reason"].startswith("This provider already has")
    assert len(models_of(world, world.provider)) == 1


def test_the_key_is_replaced_and_the_label_is_kept_with_it(world, monkeypatch):
    world.activate_provider()
    stub(monkeypatch, codes={"m"})
    setup(world, {"provider_id": str(world.provider), "api_key": SECRET + "R", "credential_name": "Production", "models": [model("m")]})
    p = world.client.get("/api/llm/providers/" + str(world.provider)).json()
    assert p["credential_name"] == "Production" and p["key_status"] == "valid"


def test_a_label_without_a_key_changes_nothing(world, monkeypatch):
    world.activate_provider()
    stub(monkeypatch, codes={"m"})
    setup(world, {"provider_id": str(world.provider), "credential_name": "Ignored", "models": [model("m")]})
    assert world.client.get("/api/llm/providers/" + str(world.provider)).json()["credential_name"] != "Ignored"


def test_a_provider_that_is_off_stays_off_when_models_are_added(world, monkeypatch):
    world.activate_provider()
    world.client.patch("/api/llm/providers/" + str(world.provider) + "/status", json={"is_active": False})
    stub(monkeypatch, codes={"m"})
    setup(world, {"provider_id": str(world.provider), "models": [model("m")]})
    assert world.client.get("/api/llm/providers/" + str(world.provider)).json()["is_active"] is False


def test_adding_models_does_not_touch_tenant_allocations(world, monkeypatch):
    world.activate_provider()
    keep = world.make_model("keep")
    world.allocate(world.tenant_a, keep)
    stub(monkeypatch, codes={"added"})
    setup(world, {"provider_id": str(world.provider), "models": [model("added", U3)]})
    assert [r["model_code"] for r in world.client.get("/api/tenants/" + str(world.tenant_a) + "/llm-allocations").json()] == ["keep"]


def test_a_newly_added_model_is_not_given_to_any_tenant(world, monkeypatch):
    world.activate_provider()
    stub(monkeypatch, codes={"added"})
    setup(world, {"provider_id": str(world.provider), "models": [model("added")]})
    assert world.client.get("/api/tenants/" + str(world.tenant_a) + "/llm-allocations").json() == []
    listed = world.client.get("/api/tenants/" + str(world.tenant_a) + "/llm-models").json()["models"]
    assert listed and all(m["enabled"] is False and m["is_usable"] is False for m in listed)


def test_a_rename_needs_no_call_so_a_provider_that_is_down_cannot_block_it(world, monkeypatch):
    world.activate_provider()
    calls = stub(monkeypatch, outcome="inconclusive", detail="The provider could not be reached")
    r = setup(world, {"provider_id": str(world.provider), "provider_edit": {"display_name": "Renamed"}, "models": []})
    assert r.status_code == 200 and r.json()["saved"] is True and r.json()["provider"]["display_name"] == "Renamed" and calls == []


def test_a_provider_name_cannot_be_blanked(world, monkeypatch):
    world.activate_provider()
    stub(monkeypatch)
    assert setup(world, {"provider_id": str(world.provider), "provider_edit": {"display_name": ""}, "models": []}).status_code == 422


def test_a_new_model_at_a_new_url_for_an_existing_provider_reuses_the_stored_key_only_once_per_url(world, monkeypatch):
    world.activate_provider()
    calls = stub(monkeypatch, by_url={"https://a.example.com/v1": listing(codes={"x", "y"}), "https://b.example.com/v1": listing(codes={"z"})})
    r = setup(world, {"provider_id": str(world.provider), "models": [model("x", "https://a.example.com/v1"), model("y", "https://a.example.com/v1"), model("z", "https://b.example.com/v1")]})
    assert sorted(r.json()["saved_model_codes"]) == ["x", "y", "z"]
    assert sorted(c[1] for c in calls) == ["https://a.example.com/v1", "https://b.example.com/v1"]
    assert {c[2] for c in calls} == {"sk-test-SECRETVALUE123"}  # the one stored key, for both URLs
