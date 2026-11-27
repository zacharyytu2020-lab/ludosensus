// Fictional example profiles for demonstrations. They describe no real game.
// Every label must be one of the model's 60 labels (checked by tests/js/examples.test.mjs).

export const EXAMPLES = [
  {
    name: "Indie pixel platformer",
    meta: "$14.99 · 2024 · 3 platforms",
    values: {
      price: "14.99", release_year: "2024", required_age: 0, dlc_count: "2", achievements: "40", n_languages: "8",
      windows: true, mac: true, linux: true,
      labels: ["Indie", "Action", "Adventure", "Single-player", "Steam Achievements", "Steam Cloud",
        "Full controller support", "2D", "Pixel Graphics", "Platformer", "Great Soundtrack", "Difficult"],
    },
  },
  {
    name: "Free-to-play arena shooter",
    meta: "Free · 2023 · blanks imputed",
    values: {
      price: "0", release_year: "2023", required_age: 0, dlc_count: "", achievements: "", n_languages: "3",
      windows: true, mac: false, linux: false,
      labels: ["Free To Play", "Action", "Multi-player", "Online PvP", "Shooter", "PvP", "First-Person"],
    },
  },
  {
    name: "Narrative visual novel",
    meta: "$9.99 · 2022 · story-led",
    values: {
      price: "9.99", release_year: "2022", required_age: 0, dlc_count: "0", achievements: "25", n_languages: "4",
      windows: true, mac: true, linux: false,
      labels: ["Indie", "Casual", "Adventure", "Single-player", "Steam Achievements", "Steam Cloud",
        "Visual Novel", "Anime", "Story Rich", "Cute", "2D", "Female Protagonist"],
    },
  },
  {
    name: "Premium open-world RPG",
    meta: "$59.99 · 2025 · unusual inputs",
    values: {
      price: "59.99", release_year: "2025", required_age: 17, dlc_count: "3", achievements: "60", n_languages: "12",
      windows: true, mac: false, linux: false,
      labels: ["RPG", "Action", "Adventure", "Single-player", "Steam Achievements", "Steam Cloud",
        "Full controller support", "Open World", "Fantasy", "Third Person", "3D", "Atmospheric", "Story Rich", "Exploration"],
    },
  },
];
