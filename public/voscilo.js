// ============================================================================
// NOVOLETNO VOŠČILO — pokaže se samo od 31. decembra do 2. januarja (vsako leto)
// v elementih [data-voscilo]; "konec" je različica po odigrani igri.
// ============================================================================
(function () {
  function newYear(now) {
    const m = now.getMonth();
    const d = now.getDate();
    if (m === 11 && d === 31) return now.getFullYear() + 1;
    if (m === 0 && d <= 2) return now.getFullYear();
    return null;
  }

  function render() {
    const year = newYear(new Date());
    document.querySelectorAll("[data-voscilo]").forEach((el) => {
      el.hidden = year === null;
      if (year === null) return;
      const text =
        el.dataset.voscilo === "konec"
          ? "Hvala, da igraš Časolov! Naj bo novo leto zdravo, veselo in polno zgodovinskega znanja."
          : "Veliko zdravja, sreče in zgodovinskega znanja v novem letu!";
      el.innerHTML = `<span class="voscilo-ic" aria-hidden="true">🎆</span><span><strong>Srečno ${year}!</strong> ${text}</span>`;
    });
  }

  render();
  // Stran, odprta čez polnoč
  document.addEventListener("visibilitychange", render);
  setInterval(render, 60000);
})();
