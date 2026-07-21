document.addEventListener("DOMContentLoaded", () => {
  const photoInput = document.getElementById("photo");
  const preview = document.getElementById("preview");
  const captionInput = document.getElementById("caption");
  const destinationsEl = document.getElementById("destinations");
  const form = document.getElementById("post-form");
  const submitBtn = document.getElementById("submit-btn");
  const resultsEl = document.getElementById("results");

  photoInput.addEventListener("change", () => {
    const file = photoInput.files[0];
    if (!file) {
      preview.hidden = true;
      return;
    }
    preview.src = URL.createObjectURL(file);
    preview.hidden = false;
  });

  function renderDestinations(data) {
    const groups = [];

    if (data.facebook.connected) {
      document.getElementById("card-facebook").classList.add("connected");
      document.getElementById("status-facebook").textContent = `Connected as ${data.facebook.userName}`;
      for (const page of data.facebook.pages) {
        groups.push({ value: `facebook:${page.id}`, label: `Facebook - ${page.name}` });
      }
    }

    if (data.linkedin.connected) {
      document.getElementById("card-linkedin").classList.add("connected");
      document.getElementById("status-linkedin").textContent = `Connected as ${data.linkedin.name}`;
      groups.push({ value: `linkedin:profile`, label: `LinkedIn - ${data.linkedin.name} (profile)` });
      for (const org of data.linkedin.organizations) {
        groups.push({ value: `linkedin:${org.urn}`, label: `LinkedIn - ${org.name} (page)` });
      }
    }

    if (data.google.connected) {
      document.getElementById("card-google").classList.add("connected");
      document.getElementById("status-google").textContent = `Connected - ${data.google.locations.length} location(s)`;
      for (const loc of data.google.locations) {
        groups.push({
          value: `google:${loc.accountName}::${loc.locationName}`,
          label: `Google Business - ${loc.title}`,
        });
      }
    }

    if (!groups.length) {
      destinationsEl.innerHTML = '<p class="hint">Connect at least one account above to see destinations here.</p>';
      return;
    }

    destinationsEl.innerHTML = groups
      .map(
        (g) => `
        <label>
          <input type="checkbox" name="destination" value="${g.value}">
          ${g.label}
        </label>`
      )
      .join("");
  }

  function loadDestinations() {
    fetch("/api/destinations")
      .then((r) => r.json())
      .then(renderDestinations);
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();

    const selected = Array.from(
      destinationsEl.querySelectorAll('input[name="destination"]:checked')
    ).map((el) => el.value);

    if (!selected.length) {
      alert("Pick at least one destination.");
      return;
    }
    if (!photoInput.files[0]) {
      alert("Choose a photo first.");
      return;
    }

    const formData = new FormData();
    formData.append("photo", photoInput.files[0]);
    formData.append("caption", captionInput.value);
    formData.append("destinations", JSON.stringify(selected));

    submitBtn.disabled = true;
    submitBtn.textContent = "Posting...";
    resultsEl.innerHTML = "";

    fetch("/api/post", { method: "POST", body: formData })
      .then((r) => r.json())
      .then((data) => {
        if (data.error) {
          resultsEl.innerHTML = `<div class="result-item error">${data.error}</div>`;
          return;
        }
        resultsEl.innerHTML = data.results
          .map(
            (r) => `
            <div class="result-item ${r.success ? "success" : "error"}">
              ${r.success ? "✓" : "✗"} ${r.name}${r.success ? " posted" : `: ${r.error}`}
            </div>`
          )
          .join("");
      })
      .catch((err) => {
        resultsEl.innerHTML = `<div class="result-item error">Request failed: ${err.message}</div>`;
      })
      .finally(() => {
        submitBtn.disabled = false;
        submitBtn.textContent = "Post";
      });
  });

  loadDestinations();
});
