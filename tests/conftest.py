"""Shared test fixtures.

The cleaned CSV is NOT part of the public repository. Tests that need it look for it at
../ICT336_131_Data.csv (or the path in env var LUDOSENSUS_CSV) and are skipped if absent.
"""
import os
import sys
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.environ["GRADIO_ANALYTICS_ENABLED"] = "False"

CSV_PATH = Path(os.environ.get("LUDOSENSUS_CSV", ROOT.parent / "ICT336_131_Data.csv"))
SEED, TEST_SIZE = 42, 0.2          # same as the notebook


@pytest.fixture(scope="session")
def service():
    from src.model_service import ModelService
    return ModelService()


@pytest.fixture(scope="session")
def cleaned_df():
    if not CSV_PATH.exists():
        pytest.skip(f"Cleaned CSV not found at {CSV_PATH} (private file, not in the public repo)")
    return pd.read_csv(CSV_PATH)


@pytest.fixture(scope="session")
def split(cleaned_df, service):
    """Re-create the notebook's stratified 80/20 split from the cleaned CSV.

    The notebook saved X (in its original row order) plus the target, so the same call with
    the same seed reproduces the same split. Used ONLY to reproduce the frozen model's
    existing results, never for tuning or model selection.
    """
    from sklearn.model_selection import train_test_split
    X = cleaned_df[service.features]
    y = cleaned_df["popular"]
    return train_test_split(X, y, test_size=TEST_SIZE, stratify=y, random_state=SEED)
