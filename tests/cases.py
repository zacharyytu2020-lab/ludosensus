"""Shared input cases, used by both the validation tests and the API tests."""
import math

VALID = {"price": 9.99, "release_year": 2022, "required_age": 0, "dlc_count": 1, "achievements": 20,
         "n_languages": 4, "windows": True, "mac": False, "linux": False, "labels": ["Indie", "Action"]}

# (field, bad value, expected fragment of the error message)
INVALID_CASES = [
    ("price", None, "required"), ("price", "", "required"), ("price", float("nan"), "required"),
    ("price", -0.01, "between"), ("price", 1000.01, "between"), ("price", "abc", "finite number"),
    ("price", math.inf, "finite number"), ("price", -math.inf, "finite number"), ("price", True, "finite number"),
    ("release_year", None, "required"), ("release_year", 2020.5, "whole number"), ("release_year", 1900, "between"),
    ("release_year", 2100, "between"), ("required_age", -1, "between"), ("required_age", 99, "between"),
    ("dlc_count", -1, "between"), ("dlc_count", 1.5, "whole number"), ("dlc_count", math.inf, "finite number"),
    ("dlc_count", 10**7, "between"), ("achievements", -3, "between"), ("achievements", 0.5, "whole number"),
    ("n_languages", 0, "between"), ("n_languages", None, "required"), ("n_languages", 500, "between"),
    ("labels", ["action"], "Unknown label"), ("labels", ["Action "], "Unknown label"),
    ("labels", ["Not a real tag"], "Unknown label"),
]

# Malformed values only a programmatic (API) client could send.
MALFORMED_CASES = [
    ("labels", 5, "must be a list"), ("labels", {"a": 1}, "must be a list"),
    ("labels", [1, 2], "Unknown label"), ("labels", [["Indie"]], "Unknown label"),
    ("windows", "false", "true or false"), ("mac", "yes", "true or false"), ("linux", 2, "true or false"),
    ("price", [9.99], "finite number"), ("price", {"v": 1}, "finite number"),
]
