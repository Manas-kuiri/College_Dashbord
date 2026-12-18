fetch("/api/public-campus")
  .then((r) => r.json())
  .then((data) => {
    const root = document.getElementById("public-notices"),
      p = document.createElement("p");
    p.textContent =
      "Saved public notices may be out of date. Reconnect to confirm the latest information.";
    root.append(p);
    for (const item of data.items || []) {
      const article = document.createElement("article"),
        h = document.createElement("h2"),
        body = document.createElement("p"),
        date = document.createElement("small");
      h.textContent = item.title;
      body.textContent = item.detail;
      date.textContent = item.date;
      article.append(h, body, date);
      root.append(article);
    }
  })
  .catch(() => {});
