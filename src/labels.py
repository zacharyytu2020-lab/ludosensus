"""Display grouping of the model's 60 label tokens.

The groups exist ONLY to make the form easier to read. The model never sees them:
it receives each selected token exactly as written (case- and space-sensitive).
The token list itself always comes from the fitted vectorizer at runtime; any token
not named below falls into "Descriptive tags".

Why near-duplicates exist: the notebook merged Steam genres, store categories and
user tags into one column, so e.g. the genre "Free To Play" and the tag "Free to Play"
became two different tokens.
"""

GENRES = ["Action", "Adventure", "Casual", "Indie", "RPG", "Simulation", "Strategy",
          "Early Access", "Free To Play"]

STORE_FEATURES = ["Single-player", "Multi-player", "Co-op", "Online Co-op", "PvP", "Online PvP",
                  "Shared/Split Screen", "Remote Play Together", "Steam Achievements",
                  "Steam Cloud", "Steam Leaderboards", "Steam Trading Cards",
                  "Full controller support", "Partial Controller Support", "Family Sharing"]


def group_vocabulary(vocab):
    """Split the fitted vocabulary into three display groups (order preserved, nothing lost)."""
    vocab_set = set(vocab)
    genres = [t for t in GENRES if t in vocab_set]
    features = [t for t in STORE_FEATURES if t in vocab_set]
    used = set(genres) | set(features)
    tags = sorted(t for t in vocab if t not in used)
    return {"Genres": genres, "Store features": features, "Descriptive tags": tags}
