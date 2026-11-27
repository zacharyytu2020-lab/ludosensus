# Data & licence

## Citation
> Bustos, M. (Fronkon Games). *Steam Games Dataset* (version 61) [Data set]. Kaggle, 26 November 2026. https://www.kaggle.com/datasets/fronkongames/steam-games-dataset. Licence: MIT (as declared by the uploader).

The data was collected by the author with [Steam-Games-Scraper](https://github.com/FronkonGames/Steam-Games-Scraper) (MIT) from the Steam Web API / Steam store and SteamSpy.

## Licence status, stated plainly
- **Declared:** the uploader declares the MIT licence on Kaggle for this dataset (checked 28 Nov 2026, version 61).
- **Not independently confirmed:** redistribution rights from the upstream sources. Valve's [Steam Web API Terms of Use](https://steamcommunity.com/dev/apiterms) reserve rights in Steam Data, and SteamSpy publishes no data licence.
- This is not legal advice, and the project does not claim that any use is legally cleared.

## What this repository publishes, and what it does not
| Material | Published? | Why |
|---|---|---|
| Trained model `model/model.joblib` (+ `model_info.json`) | Yes | Derived work; contains model parameters, no game records |
| Aggregate statistics `data/*.json` | Yes | Counts and shares only; no individual games |
| Website (charts, predictions) | Yes (when deployed) | Aggregates and model output only |
| Original or cleaned dataset (CSV) | **No** | Row-level Steam/SteamSpy data; upstream rights unconfirmed |

## How to obtain the data (for reproduction)
Download it yourself from Kaggle, under Kaggle's terms and the dataset's declared licence:
```python
import kagglehub
# Pin the version used by this project (confirm the handle syntax in the kagglehub documentation):
path = kagglehub.dataset_download("fronkongames/steam-games-dataset/versions/61")
```
Then follow the project notebook's cleaning steps. Kaggle may stop offering older versions, so exact reproduction can't be guaranteed.

## Educational-use disclaimer
This is an educational project for ICT336 Machine Learning (Group Phoenix, Section 131, Rangsit University). The model and website are provided **"as is", without warranty of any kind**. Predictions describe historical player-review patterns of released Steam games. They are uncalibrated estimates and are not suitable for commercial, financial or investment decisions. They say nothing about sales, revenue or player numbers.

Not affiliated with or endorsed by Valve Corporation or SteamSpy. Steam is a trademark of Valve Corporation.

**Privacy:** the app stores nothing users type and keeps no request logs; the hosting platform may keep standard technical request logs (such as IP address and time).

Rights holders who object to any published material can contact the project team, and it will be removed promptly.

See also `THIRD_PARTY_NOTICES.md`.
