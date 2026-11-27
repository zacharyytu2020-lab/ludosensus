"""Input validation: invalid, missing and unusual inputs never crash and are handled clearly."""
import math

import pytest

from cases import INVALID_CASES, MALFORMED_CASES, VALID
from src.validation import validate


@pytest.fixture
def check(service):
    return lambda **changes: validate(dict(VALID, **changes), service.vocabulary, service.stats["numeric_ranges"])


def test_valid_input_passes_without_warnings(check):
    res = check()
    assert res.ok and not res.warnings and not res.blank_optional
    assert res.values["labels"] == "Action,Indie"     # vocabulary order, exact tokens, no spaces


@pytest.mark.parametrize("field,value,message", INVALID_CASES)
def test_invalid_inputs_are_rejected(check, field, value, message):
    res = check(**{field: value})
    assert not res.ok
    assert any(message in e for e in res.errors), res.errors


@pytest.mark.parametrize("field,value,message", MALFORMED_CASES)
def test_malformed_programmatic_inputs_are_rejected_not_crashing(check, field, value, message):
    res = check(**{field: value})
    assert not res.ok
    assert any(message in e for e in res.errors), res.errors


@pytest.mark.parametrize("flag,expected", [(True, 1), (False, 0), (1, 1), (0, 0), (None, 0)])
def test_platform_flags_accept_booleans_and_0_1(check, flag, expected):
    res = check(mac=flag)
    assert res.ok and res.values["mac"] == expected


def test_no_platform_is_rejected(check):
    res = check(windows=False, mac=False, linux=False)
    assert not res.ok and any("platform" in e for e in res.errors)


def test_several_errors_reported_together(check):
    res = check(price=-1, n_languages=0, windows=False)
    assert len(res.errors) == 3


@pytest.mark.parametrize("field", ["dlc_count", "achievements"])
@pytest.mark.parametrize("blank", [None, "", float("nan")])
def test_optional_fields_may_be_blank(check, field, blank):
    res = check(**{field: blank})
    assert res.ok and field in res.blank_optional and math.isnan(res.values[field])


def test_numeric_strings_are_accepted(check):
    res = check(price="4.99", release_year="2021")
    assert res.ok and res.values["price"] == 4.99 and res.values["release_year"] == 2021


def test_price_is_not_rounded(check):
    assert check(price=9.999).values["price"] == 9.999


@pytest.mark.parametrize("changes,expected", [
    ({"price": 59.99}, "unusual"), ({"release_year": 2027}, "extrapolation"),
    ({"achievements": 5000}, "unusual"), ({"n_languages": 60}, "unusual"),
    ({"labels": []}, "No genres"),
])
def test_unusual_inputs_warn_but_still_validate(check, changes, expected):
    res = check(**changes)
    assert res.ok and any(expected in w for w in res.warnings), res.warnings


def test_all_60_labels_accepted_and_duplicates_removed(check, service):
    res = check(labels=service.vocabulary + ["Indie", "Indie"])
    assert res.ok and res.values["labels"].split(",") == service.vocabulary


def test_single_label_string_accepted(check):
    assert check(labels="Indie").values["labels"] == "Indie"
