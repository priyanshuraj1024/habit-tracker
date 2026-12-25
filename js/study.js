// Study mode: its own page, reached from the button under the tracker.
// Phase 5 fills this in: subjects, CAT-1 / CAT-2 / FAT countdowns and study habits per subject.

export function renderStudy(el) {
  el.innerHTML = `
    <h1 class="page-title">Study mode</h1>
    <div class="panels">
      <div class="pan wide">
        <h2>Coming in Phase 5</h2>
        <p class="sub">Your subjects, countdowns to CAT-1, CAT-2 and FAT, and study habits for each subject will live here, away from your main tracker.</p>
        <a class="btn primary" href="#tracker" style="display:inline-flex;align-items:center;text-decoration:none">← Back to tracker</a>
      </div>
    </div>`;
}
