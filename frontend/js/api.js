// Talks only to this site's own server (same origin). No third-party requests.

export async function getBootstrap() {
  const res = await fetch("/api/bootstrap", { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Could not load site data (HTTP ${res.status})`);
  return res.json();
}

/** POST the form values; returns { status, body }. 422 carries { errors: [...] }. */
export async function predict(payload) {
  const res = await fetch("/api/predict", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  let body;
  try { body = await res.json(); } catch { body = { ok: false, errors: ["Unexpected server response."] }; }
  return { status: res.status, body };
}
