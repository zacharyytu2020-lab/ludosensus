# Third-party notices

This project (an ICT336 Machine Learning student project, Group Phoenix, Rangsit University) uses the third-party material listed below. The licence of this project's own source code is a separate decision of the project team and is not implied by any notice here.

---

## 1. Steam Games Dataset: dataset used to train the model and compute aggregate statistics

- **Title:** Steam Games Dataset
- **Author / maintainer:** Martin Bustos (Fronkon Games)
- **Source:** https://www.kaggle.com/datasets/fronkongames/steam-games-dataset
- **Version used:** 61 (published on Kaggle 26 Nov 2026, "Update: games.csv"; 125,855 games)
- **Licence:** MIT, **as declared by the uploader on Kaggle** (checked 28 Nov 2026). The Kaggle page publishes no copyright line for the data, so the notice below credits the named author.

**What this repository contains from the dataset:** derived works only.
- The trained model (`model/model.joblib`) contains decision-tree parameters, 60 label strings and median values, but no game records.
- Aggregate statistics (`data/*.json`) contain counts and shares only.

**The dataset itself (original or cleaned CSV) is not redistributed here.**

> MIT License
>
> Copyright (c) Martin Bustos (Fronkon Games)
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

### Upstream data sources and their status
The dataset was collected with the MIT-licensed [Steam-Games-Scraper](https://github.com/FronkonGames/Steam-Games-Scraper) (Copyright (c) 2022 Martin Bustos) from:
- **Steam** (Valve Corporation): the Steam Web API and Steam store pages. Store fields include price, release date, age rating, DLC, achievements, languages, platforms, genres and categories. These are governed by the [Steam Web API Terms of Use](https://steamcommunity.com/dev/apiterms), under which Steam Data remains the property of Valve and all rights not explicitly granted are reserved.
- **SteamSpy** (https://steamspy.com): positive/negative review counts (used to define the "Popular" target) and user tags. No data licence is published.

**Status:** the MIT licence above is the uploader's declaration. Redistribution rights from the upstream sources (Valve/Steam, SteamSpy) have **not been independently confirmed**. For that reason only derived, aggregate material is published, and the project will remove material promptly if a rights holder asks.

**Trademarks:** not affiliated with or endorsed by Valve Corporation or SteamSpy. Steam and the Steam logo are trademarks and/or registered trademarks of Valve Corporation. No Valve or Steam logos are used.

---

## 2. D3.js 7.9.0: `frontend/vendor/d3-7.9.0.min.js`
ISC License, Copyright 2010-2023 Mike Bostock. Full text: `frontend/vendor/LICENSE-d3.txt`. Source: https://www.npmjs.com/package/d3 (integrity-checked against the npm registry).

## 3. Fonts: `frontend/fonts/`
All under the SIL Open Font License 1.1; full texts are shipped next to the font files.
- **Inter** 4.1, Copyright (c) 2016 The Inter Project Authors (https://github.com/rsms/inter). `LICENSE-Inter.txt`
- **JetBrains Mono** 2.304, Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono). `LICENSE-JetBrainsMono.txt`
- **Unbounded**, Copyright 2022 The Unbounded Project Authors (https://github.com/googlefonts/unbounded). `LICENSE-Unbounded.txt`

## 4. Python packages (installed at runtime, not redistributed here)
scikit-learn, pandas, NumPy, SciPy, joblib, threadpoolctl, FastAPI, Uvicorn, Gradio and Plotly are used under their own licences. See each package's distribution.
