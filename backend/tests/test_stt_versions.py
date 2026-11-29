"""Provider > Version > Models. A provider has the one key; it has any number of versions; a version has any number of models.

The version code is the id used when a model is called. It is unique across all providers. A version has no on/off switch of its own.
"""

import json
import uuid

import pytest
from sqlalchemy import text

from tests.conftest import SECRET, stt_usable

URL = "/api/stt/providers/setup"
NO_VERSION = "no version provided"


def _versions(stt, provider="OpenAI"):
    with stt.engine.connect() as c:
        return {
            r[0]: {"id": r[1], "name": r[2], "models": r[3]}
            for r in c.execute(
                text(
                    "SELECT v.version_code, v.id, v.display_name, "
                    "(SELECT count(*) FROM sa_stt_models m WHERE m.version_id = v.id) "
                    "FROM sa_stt_provider_versions v JOIN sa_stt_providers p ON p.id = v.provider_id WHERE lower(p.display_name) = lower(:n)"
                ),
                {"n": provider},
            )
        }


def _model_versions(stt):
    with stt.engine.connect() as c:
        return {r[0]: r[1] for r in c.execute(text("SELECT m.model_code, v.version_code FROM sa_stt_models m JOIN sa_stt_provider_versions v ON v.id = m.version_id"))}


def _audit(stt, like="stt_version_%"):
    with stt.engine.connect() as c:
        return [r[0] for r in c.execute(text("SELECT action FROM sa_audit_log WHERE action LIKE :a"), {"a": like})]


def _count(stt, table):
    with stt.engine.connect() as c:
        return c.execute(text(f"SELECT count(*) FROM {table}")).scalar()


def _open_ai(stt):
    """OpenAI with two versions and three models, as the Super Admin would type it."""
    r = stt.new_provider(
        "Acme AI",
        versions=[
            {"version_name": "GPT-4o Transcribe", "models": [{"model_code": "gpt-4o-transcribe"}, {"model_code": "gpt-4o-transcribe-2025-12-15"}]},
            {"version_name": "GPT Transcribe", "version_code": "acme-gpt-transcribe", "models": [{"model_code": "gpt-transcribe"}]},
        ],
    )
    assert r.status_code == 200, r.text
    return r


# ----------------------------------------------------------------------- add
def test_a_provider_is_saved_with_versions_and_their_models(stt):
    r = _open_ai(stt)
    body = r.json()
    assert body["saved"] is True and body["default_version_created"] is False and body["placeholder_created"] is False
    assert body["provider"]["version_count"] == 2 and body["provider"]["model_count"] == 3
    assert {v["version_code"]: v["model_count"] for v in body["versions"]} == {"acme-ai-gpt-4o-transcribe": 2, "acme-gpt-transcribe": 1}
    assert _model_versions(stt) == {
        "gpt-4o-transcribe": "acme-ai-gpt-4o-transcribe",
        "gpt-4o-transcribe-2025-12-15": "acme-ai-gpt-4o-transcribe",
        "gpt-transcribe": "acme-gpt-transcribe",
    }
    assert all(m["is_active"] is False for m in body["models"])  # new models start off
    assert {(m["model_code"], m["version_name"]) for m in body["models"]} == {
        ("gpt-4o-transcribe", "GPT-4o Transcribe"), ("gpt-4o-transcribe-2025-12-15", "GPT-4o Transcribe"), ("gpt-transcribe", "GPT Transcribe"),
    }
    assert "2 version(s) added." in body["detail"] and _audit(stt) == ["stt_version_created", "stt_version_created"]


def test_the_version_code_is_made_from_the_provider_and_version_names_unless_typed(stt):
    codes = {v["display_name"]: v["version_code"] for v in _open_ai(stt).json()["versions"]}
    assert codes == {"GPT-4o Transcribe": "acme-ai-gpt-4o-transcribe", "GPT Transcribe": "acme-gpt-transcribe"}


def test_a_typed_version_code_is_trimmed_and_lowercased(stt):
    r = stt.new_provider("Case Co", versions=[{"version_name": "V1", "version_code": "  Case-V1 ", "models": []}])
    assert [v["version_code"] for v in r.json()["versions"]] == ["case-v1"]


def test_a_version_code_is_unique_across_all_providers(stt):
    assert stt.new_provider("First Co", versions=[{"version_name": "Turbo", "version_code": "turbo", "models": [{"model_code": "t1"}]}]).status_code == 200
    r = stt.new_provider("Second Co", versions=[{"version_name": "Turbo", "version_code": "turbo", "models": [{"model_code": "t2"}]}])
    assert r.status_code == 409 and "version code turbo is already used" in r.json()["detail"]
    assert _count(stt, "sa_stt_providers") == 10 and "t2" not in _model_versions(stt)  # nothing of the second save stayed


def test_two_versions_that_would_get_the_same_code_get_a_number(stt):
    stt.new_provider("A B", versions=[{"version_name": "C D", "models": [{"model_code": "m1"}]}])
    r = stt.new_provider("A-B", versions=[{"version_name": "C-D", "models": [{"model_code": "m2"}]}])
    assert [v["version_code"] for v in r.json()["versions"]] == ["a-b-c-d-2"]


def test_a_version_name_is_unique_inside_a_provider_but_not_across_providers(stt):
    r = stt.new_provider("Name Co", versions=[{"version_name": "Turbo", "models": []}])
    assert r.status_code == 200
    pid = r.json()["provider"]["id"]
    again = stt.client.post(URL, json={"provider_id": pid, "versions": [{"version_name": "TURBO", "models": []}]})
    assert again.status_code == 409 and "already has a version named" in again.json()["detail"]
    assert stt.new_provider("Other Co", versions=[{"version_name": "Turbo", "models": []}]).status_code == 200


def test_the_same_version_listed_twice_in_one_request_is_refused(stt):
    r = stt.new_provider("Twice Co", versions=[{"version_name": "V", "models": []}, {"version_name": "v", "models": []}])
    assert r.status_code == 422 and _count(stt, "sa_stt_providers") == 9
    r = stt.new_provider("Twice Co", versions=[{"version_name": "A", "version_code": "same-code", "models": []}, {"version_name": "B", "version_code": "same-code", "models": []}])
    assert r.status_code == 422


@pytest.mark.parametrize("code", ["a", "-lead", "_lead", "has space", "semi;colon", "x" * 51, "", "   ", "ünï"])
def test_a_bad_version_code_is_refused_and_nothing_is_saved(stt, code):
    r = stt.new_provider("Bad Code Co", versions=[{"version_name": "V", "version_code": code, "models": []}])
    assert r.status_code == 422 and _count(stt, "sa_stt_providers") == 9


# ---------------------------------------------------------- no version typed
def test_models_with_no_version_go_under_the_no_version_provided_version(stt):
    r = stt.new_provider("Plain Co", models=["m1", "m2"])
    body = r.json()
    assert body["default_version_created"] is True and body["placeholder_created"] is False
    assert [(v["display_name"], v["version_code"], v["model_count"]) for v in body["versions"]] == [(NO_VERSION, "plain-co-default", 2)]
    assert "no version provided" in body["detail"]


def test_no_version_and_no_model_makes_the_default_version_and_the_placeholder(stt):
    body = stt.new_provider("Bare Co").json()
    assert body["default_version_created"] is True and body["placeholder_created"] is True
    assert [(v["display_name"], v["model_count"]) for v in body["versions"]] == [(NO_VERSION, 1)]
    assert _model_versions(stt) == {"no model provided": "bare-co-default"}


def test_the_default_version_is_made_once_and_reused(stt):
    stt.new_provider("Reuse Co", models=["m1"])
    body = stt.save("Reuse Co", ["m2"]).json()
    assert body["default_version_created"] is False and body["provider"]["version_count"] == 1
    assert _model_versions(stt) == {"m1": "reuse-co-default", "m2": "reuse-co-default"}


def test_a_named_version_with_no_models_gets_the_placeholder_and_no_default_version(stt):
    body = stt.new_provider("Lonely Co", versions=[{"version_name": "Only", "models": []}]).json()
    assert body["default_version_created"] is False and body["placeholder_created"] is True
    assert [(v["display_name"], v["model_count"]) for v in body["versions"]] == [("Only", 1)]
    assert _model_versions(stt) == {"no model provided": "lonely-co-only"}


def test_models_and_a_named_version_can_be_saved_together(stt):
    body = stt.new_provider("Mixed Co", models=["plain-1"], versions=[{"version_name": "Named", "models": [{"model_code": "named-1"}]}]).json()
    assert _model_versions(stt) == {"plain-1": "mixed-co-default", "named-1": "mixed-co-named"} and body["provider"]["version_count"] == 2


# --------------------------------------------------------- an existing provider
def test_models_can_be_added_to_a_version_that_exists(stt):
    body = _open_ai(stt).json()
    version = next(v["id"] for v in body["versions"] if v["version_code"] == "acme-gpt-transcribe")
    r = stt.client.post(URL, json={"provider_id": body["provider"]["id"], "versions": [{"version_id": version, "models": [{"model_code": "gpt-transcribe-2"}]}]})
    assert r.status_code == 200 and r.json()["saved_model_codes"] == ["gpt-transcribe-2"]
    assert _model_versions(stt)["gpt-transcribe-2"] == "acme-gpt-transcribe"


def test_a_model_name_is_unique_across_the_whole_provider(stt):
    body = _open_ai(stt).json()
    other = next(v["id"] for v in body["versions"] if v["version_code"] == "acme-gpt-transcribe")
    r = stt.client.post(URL, json={"provider_id": body["provider"]["id"], "versions": [{"version_id": other, "models": [{"model_code": "gpt-4o-transcribe"}, {"model_code": "fresh"}]}]})
    assert [x["model_code"] for x in r.json()["rejected"]] == ["gpt-4o-transcribe"] and r.json()["saved_model_codes"] == ["fresh"]
    assert _model_versions(stt)["gpt-4o-transcribe"] == "acme-ai-gpt-4o-transcribe"  # it stayed where it was


def test_the_same_model_name_under_two_versions_of_one_request_is_refused(stt):
    r = stt.new_provider("Dup Co", versions=[{"version_name": "A", "models": [{"model_code": "m"}]}, {"version_name": "B", "models": [{"model_code": "m"}]}])
    assert r.status_code == 422 and _count(stt, "sa_stt_providers") == 9


def test_a_version_of_another_provider_is_refused_and_nothing_is_saved(stt):
    mine = _open_ai(stt).json()
    theirs = stt.new_provider("Other Co", models=["o1"]).json()
    foreign = theirs["versions"][0]["id"]
    r = stt.client.post(URL, json={"provider_id": mine["provider"]["id"], "models": [{"model_code": "wanted"}], "versions": [{"version_id": foreign, "models": [{"model_code": "x1"}]}]})
    assert r.status_code == 422 and "does not belong" in r.json()["detail"]
    assert "wanted" not in _model_versions(stt) and "x1" not in _model_versions(stt)


def test_an_unknown_version_is_refused(stt):
    body = _open_ai(stt).json()
    assert stt.client.post(URL, json={"provider_id": body["provider"]["id"], "versions": [{"version_id": str(uuid.uuid4()), "models": []}]}).status_code == 404


def test_a_version_id_and_a_version_name_together_are_refused(stt):
    body = _open_ai(stt).json()
    v = body["versions"][0]["id"]
    for card in ({"version_id": v, "version_name": "X", "models": []}, {"models": []}, {"version_id": v, "version_code": "x-code", "models": []}):
        assert stt.client.post(URL, json={"provider_id": body["provider"]["id"], "versions": [card]}).status_code == 422


def test_a_new_provider_cannot_name_an_existing_version(stt):
    r = stt.client.post(URL, json={"provider_name": "Fresh Co", "api_key": SECRET, "versions": [{"version_id": str(uuid.uuid4()), "models": []}]})
    assert r.status_code == 422 and _count(stt, "sa_stt_providers") == 9


# --------------------------------------------------------------- version changes
def _first(body, code):
    return next(v["id"] for v in body["versions"] if v["version_code"] == code)


def test_a_version_can_be_renamed_and_recoded(stt):
    body = _open_ai(stt).json()
    vid = _first(body, "acme-ai-gpt-4o-transcribe")
    r = stt.save("Acme AI", version_changes=[{"version_id": vid, "display_name": "GPT-4o Transcribe Pro", "version_code": "acme-pro"}])
    out = r.json()
    assert r.status_code == 200 and out["saved"] is True and out["version_changes_applied"] == 1 and "1 change(s) to existing versions" in out["detail"]
    assert {v["version_code"]: v["display_name"] for v in out["versions"]}["acme-pro"] == "GPT-4o Transcribe Pro"
    assert {m["version_code"] for m in out["models"] if m["model_code"].startswith("gpt-4o")} == {"acme-pro"}
    assert "stt_version_updated" in _audit(stt)


def test_the_same_name_or_code_is_not_a_change(stt):
    body = _open_ai(stt).json()
    vid = _first(body, "acme-gpt-transcribe")
    r = stt.save("Acme AI", version_changes=[{"version_id": vid, "display_name": "gpt transcribe".title().replace("Gpt", "GPT"), "version_code": "ACME-GPT-TRANSCRIBE"}])
    assert r.json()["version_changes_applied"] == 0 and r.json()["detail"] == "Nothing changed."


def test_a_code_that_another_provider_has_is_refused_for_a_rename_and_nothing_else_is_saved(stt):
    stt.new_provider("Taken Co", versions=[{"version_name": "T", "version_code": "taken-code", "models": [{"model_code": "t1"}]}])
    body = _open_ai(stt).json()
    vid = _first(body, "acme-gpt-transcribe")
    r = stt.save("Acme AI", ["extra-model"], version_changes=[{"version_id": vid, "version_code": "taken-code"}])
    assert r.status_code == 409 and "version code taken-code is already used" in r.json()["detail"]
    assert "extra-model" not in _model_versions(stt) and "acme-gpt-transcribe" in _versions(stt, "Acme AI")


def test_a_name_that_the_provider_already_has_is_refused_for_a_rename(stt):
    body = _open_ai(stt).json()
    r = stt.save("Acme AI", version_changes=[{"version_id": _first(body, "acme-gpt-transcribe"), "display_name": "gpt-4o transcribe"}])
    assert r.status_code == 409 and "already has a version named" in r.json()["detail"]


def test_a_version_can_be_deleted_with_its_models(stt):
    body = _open_ai(stt).json()
    r = stt.save("Acme AI", version_changes=[{"version_id": _first(body, "acme-ai-gpt-4o-transcribe"), "delete": True}])
    out = r.json()
    assert r.status_code == 200 and out["version_changes_applied"] == 1
    assert sorted(_model_versions(stt)) == ["gpt-transcribe"] and [v["version_code"] for v in out["versions"]] == ["acme-gpt-transcribe"]
    assert _audit(stt, "stt_version_deleted") == ["stt_version_deleted"] and _audit(stt, "stt_model_deleted") == ["stt_model_deleted"] * 2


def test_deleting_every_version_leaves_the_provider_assignable(stt):
    body = stt.new_provider("Last Co", versions=[{"version_name": "Only", "models": [{"model_code": "m1"}]}]).json()
    out = stt.save("Last Co", version_changes=[{"version_id": body["versions"][0]["id"], "delete": True}]).json()
    assert out["placeholder_created"] is True and out["default_version_created"] is True
    assert _model_versions(stt) == {"no model provided": "last-co-default"}


def test_a_version_with_a_model_that_a_tenant_has_cannot_be_deleted_and_nothing_else_is_saved(stt):
    body = _open_ai(stt).json()
    model = next(m["id"] for m in body["models"] if m["model_code"] == "gpt-transcribe")
    assert stt.grant(stt.tenant_a, model).status_code == 201
    r = stt.save("Acme AI", ["extra-model"], key="a-new-key-123456", version_changes=[{"version_id": _first(body, "acme-gpt-transcribe"), "delete": True}])
    assert r.status_code == 409 and "tenant allocation(s) still use" in r.json()["detail"]
    assert "extra-model" not in _model_versions(stt) and "acme-gpt-transcribe" in _versions(stt, "Acme AI")
    assert _audit(stt, "stt_version_deleted") == [] and _audit(stt, "stt_cred_replaced") == []


def test_a_model_deleted_and_its_version_deleted_in_one_save_work_together(stt):
    body = _open_ai(stt).json()
    vid = _first(body, "acme-ai-gpt-4o-transcribe")
    ids = [m["id"] for m in body["models"] if m["version_id"] == vid]
    r = stt.save("Acme AI", model_changes=[{"model_id": ids[0], "delete": True}], version_changes=[{"version_id": vid, "delete": True}])
    assert r.status_code == 200 and sorted(_model_versions(stt)) == ["gpt-transcribe"]


@pytest.mark.parametrize(
    "change",
    [
        {"display_name": "x"},  # no version id
        {"version_id": "00000000-0000-0000-0000-000000000001"},  # changes nothing
        {"version_id": "00000000-0000-0000-0000-000000000001", "delete": True, "display_name": "x"},
        {"version_id": "00000000-0000-0000-0000-000000000001", "version_code": "Bad Code"},
        {"version_id": "00000000-0000-0000-0000-000000000001", "display_name": ""},
        {"version_id": "00000000-0000-0000-0000-000000000001", "unknown": 1},
    ],
)
def test_badly_shaped_version_changes_are_refused(stt, change):
    _open_ai(stt)
    assert stt.save("Acme AI", version_changes=[change]).status_code == 422


def test_version_changes_need_a_provider_that_exists_and_each_version_once(stt):
    vid = str(uuid.uuid4())
    assert stt.client.post(URL, json={"provider_name": "Brand New", "api_key": SECRET, "version_changes": [{"version_id": vid, "delete": True}]}).status_code == 422
    body = _open_ai(stt).json()
    v = _first(body, "acme-gpt-transcribe")
    assert stt.save("Acme AI", version_changes=[{"version_id": v, "delete": True}, {"version_id": v, "display_name": "x"}]).status_code == 422
    assert stt.save("Acme AI", versions=[{"version_id": v, "models": []}, {"version_id": v, "models": []}]).status_code == 422
    assert stt.save("Acme AI", version_changes=[{"version_id": v, "display_name": "x"}, {"version_id": v, "version_code": "other-code"}]).status_code == 422
    # A deleted version cannot also get new models.
    assert stt.save("Acme AI", versions=[{"version_id": v, "models": [{"model_code": "late"}]}], version_changes=[{"version_id": v, "delete": True}]).status_code == 422
    assert "late" not in _model_versions(stt)


def test_a_version_can_be_renamed_and_get_new_models_in_the_same_save(stt):
    # The Edit form does this when the Super Admin renames a version and types a new model under it.
    body = _open_ai(stt).json()
    vid = _first(body, "acme-gpt-transcribe")
    r = stt.save("Acme AI", versions=[{"version_id": vid, "models": [{"model_code": "gpt-transcribe-new"}]}], version_changes=[{"version_id": vid, "display_name": "GPT Transcribe 2", "version_code": "acme-gpt2"}])
    out = r.json()
    assert r.status_code == 200, r.text
    assert _model_versions(stt)["gpt-transcribe-new"] == "acme-gpt2" and _model_versions(stt)["gpt-transcribe"] == "acme-gpt2"
    assert out["version_changes_applied"] == 1 and out["saved_model_codes"] == ["gpt-transcribe-new"]


def test_a_model_can_be_deleted_in_one_version_and_added_again_under_a_new_version_in_one_save(stt):
    # The exact save that failed on screen: rename a version, delete its model, type new models, move a model name to a new version.
    body = stt.new_provider("Open Co", models=["whisper-1"]).json()
    default = body["versions"][0]
    model = body["models"][0]["id"]
    r = stt.save(
        "Open Co",
        versions=[
            {"version_id": default["id"], "models": [{"model_code": "gpt-4o-transcribe"}]},
            {"version_name": "open-mini", "version_code": "open-mini", "models": [{"model_code": "gpt-4o-mini-transcribe"}]},
            {"version_name": "open-whisper-1", "version_code": "open-whisper-1", "models": [{"model_code": "whisper-1"}]},
        ],
        version_changes=[{"version_id": default["id"], "display_name": "open-gpt-4o-transcribe", "version_code": "open-gpt-4o-transcribe"}],
        model_changes=[{"model_id": model, "delete": True}],
    )
    assert r.status_code == 200, r.text
    assert _model_versions(stt) == {"gpt-4o-transcribe": "open-gpt-4o-transcribe", "gpt-4o-mini-transcribe": "open-mini", "whisper-1": "open-whisper-1"}


# ------------------------------------------------------------------- the rest
def test_the_versions_route_lists_versions_with_their_model_counts(stt):
    body = _open_ai(stt).json()
    stt.new_provider("Other Co", models=["o1"])
    everything = stt.client.get("/api/stt/versions").json()
    assert len(everything) == 3
    mine = stt.client.get("/api/stt/versions", params={"provider_id": body["provider"]["id"]}).json()
    assert {v["version_code"]: v["model_count"] for v in mine} == {"acme-ai-gpt-4o-transcribe": 2, "acme-gpt-transcribe": 1}
    assert set(mine[0]) == {"id", "provider_id", "provider_name", "version_code", "display_name", "description", "sort_order", "model_count", "created_at", "updated_at"}
    assert all(v["provider_name"] == "Acme AI" for v in mine)


def test_models_and_allocations_carry_the_version(stt):
    body = _open_ai(stt).json()
    model = next(m["id"] for m in body["models"] if m["model_code"] == "gpt-transcribe")
    listed = next(m for m in stt.client.get("/api/stt/models").json() if m["id"] == model)
    assert (listed["version_code"], listed["version_name"], listed["provider_name"]) == ("acme-gpt-transcribe", "GPT Transcribe", "Acme AI")
    stt.grant(stt.tenant_a, model)
    alloc = stt.client.get(f"/api/tenants/{stt.tenant_a}/stt-allocations").json()[0]
    assert (alloc["provider_name"], alloc["version_code"], alloc["version_name"], alloc["model_code"]) == ("Acme AI", "acme-gpt-transcribe", "GPT Transcribe", "gpt-transcribe")


def test_a_version_has_no_switch_so_access_follows_the_model_only(stt):
    body = _open_ai(stt).json()
    model = next(m["id"] for m in body["models"] if m["model_code"] == "gpt-transcribe")
    stt.grant(stt.tenant_a, model)
    assert stt_usable(stt, stt.tenant_a, model) is False  # the model is off
    stt.switch(model)
    assert stt_usable(stt, stt.tenant_a, model) is True
    stt.save("Acme AI", version_changes=[{"version_id": _first(body, "acme-gpt-transcribe"), "display_name": "Renamed", "version_code": "renamed-code"}])
    assert stt_usable(stt, stt.tenant_a, model) is True  # a rename of the version does not change access


def test_deleting_a_provider_deletes_its_versions(stt):
    body = _open_ai(stt).json()
    pid = body["provider"]["id"]
    impact = stt.client.get(f"/api/stt/providers/{pid}/delete-impact").json()
    assert impact["version_count"] == 2 and impact["model_count"] == 3 and impact["can_delete"] is True and "provider_code" not in impact
    done = stt.client.delete(f"/api/stt/providers/{pid}", params={"confirm": "Acme AI"})
    assert done.status_code == 200 and done.json() == {"provider_name": "Acme AI", "versions_deleted": 2, "models_deleted": 3}
    assert _count(stt, "sa_stt_provider_versions") == 0 and _count(stt, "sa_stt_models") == 0


def test_the_provider_name_is_unique_and_a_rename_through_the_update_route_is_checked(stt):
    assert stt.new_provider("Unique Co").status_code == 200
    pid = stt.pid("Deepgram")
    taken = stt.client.patch(f"/api/stt/providers/{pid}", json={"display_name": "  unique   CO "})
    assert taken.status_code == 409 and "already exists" in taken.json()["detail"]
    assert stt.client.patch(f"/api/stt/providers/{pid}", json={"display_name": "Deepgram EU"}).status_code == 200
    assert stt.client.patch(f"/api/stt/providers/{pid}", json={"display_name": "DEEPGRAM eu"}).status_code == 200  # its own name, other case


def test_the_whole_save_with_versions_is_all_or_nothing(stt):
    """A version is added, then a later part is refused: neither the version nor its models nor the key may stay."""
    body = _open_ai(stt).json()
    keep = _first(body, "acme-gpt-transcribe")
    r = stt.save(
        "Acme AI",
        key="rotated-key-123456",
        versions=[{"version_name": "Brand New Version", "models": [{"model_code": "bn-1"}]}],
        version_changes=[{"version_id": keep, "version_code": "acme-ai-gpt-4o-transcribe"}],  # clashes with the other version
    )
    assert r.status_code == 409
    assert "bn-1" not in _model_versions(stt) and "acme-ai-brand-new-version" not in _versions(stt, "Acme AI")
    assert _audit(stt, "stt_cred_replaced") == []


def test_a_version_that_was_added_is_undone_when_a_later_version_in_the_same_save_is_refused(stt):
    stt.new_provider("Holder Co", versions=[{"version_name": "T", "version_code": "holder-code", "models": [{"model_code": "h1"}]}])
    r = stt.new_provider(
        "Second Co",
        versions=[
            {"version_name": "First Fine", "models": [{"model_code": "f1"}]},
            {"version_name": "Second Clash", "version_code": "holder-code", "models": [{"model_code": "f2"}]},
        ],
    )
    assert r.status_code == 409
    assert _count(stt, "sa_stt_providers") == 10 and _count(stt, "sa_stt_provider_versions") == 1
    assert "f1" not in _model_versions(stt) and _audit(stt) == ["stt_version_created"]


def test_no_secret_reaches_a_version_reply_or_an_audit_row(stt):
    body = _open_ai(stt)
    assert SECRET not in body.text
    with stt.engine.connect() as c:
        assert SECRET not in str(c.execute(text("SELECT * FROM sa_audit_log")).all())
