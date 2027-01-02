function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalize(value) {
  return String(value || '').trim().toLowerCase();
}

function hasWholeWord(text, query) {
  if (!text || !query) return false;
  const re = new RegExp(`(^|[^a-z0-9])${escapeRegExp(query)}([^a-z0-9]|$)`, 'i');
  return re.test(text);
}

function hasWordPrefix(text, query) {
  if (!text || !query) return false;
  const re = new RegExp(`(^|[^a-z0-9])${escapeRegExp(query)}`, 'i');
  return re.test(text);
}

function hasParentheticalAcronym(text, query) {
  if (!text || !query) return false;
  const re = new RegExp(`\\(${escapeRegExp(query)}\\)`, 'i');
  return re.test(text);
}

/**
 * Score how well a query matches a text field.
 * Short queries (<= 2 chars, e.g. "ED", "PE") ONLY match whole words so
 * unrelated mid-word substrings like "post-procedure" never match "ed".
 */
function scoreField(rawText, query, { exact, acronym, whole, prefix, substring }) {
  const text = normalize(rawText);
  if (!text || !query) return 0;
  if (exact && text === query) return exact;
  if (acronym && hasParentheticalAcronym(text, query)) return acronym;
  if (hasWholeWord(text, query)) return whole;
  if (query.length >= 3 && prefix && hasWordPrefix(text, query)) return prefix;
  if (query.length >= 4 && substring && text.includes(query)) return substring;
  return 0;
}

export function scoreSymptom(sym, rawQuery) {
  const q = normalize(rawQuery);
  if (!q) return 0;
  return Math.max(
    scoreField(sym?.name, q, { exact: 100, acronym: 95, whole: 82, prefix: 65, substring: 15 }),
    scoreField(sym?.query, q, { exact: 75, whole: 55, prefix: 45, substring: 12 }),
    scoreField(sym?.specialty, q, { exact: 50, whole: 35, prefix: 25, substring: 8 }),
  );
}

export function scoreSpecialty(spec, rawQuery) {
  const q = normalize(rawQuery);
  if (!q) return 0;
  return Math.max(
    scoreField(spec?.name, q, { exact: 100, acronym: 95, whole: 85, prefix: 60, substring: 15 }),
    scoreField(spec?.desc, q, { whole: 40, prefix: 25, substring: 10 }),
  );
}

export function scoreDoctor(doc, rawQuery) {
  const q = normalize(rawQuery);
  if (!q) return 0;
  return Math.max(
    scoreField(doc?.name, q, { exact: 100, whole: 85, prefix: 60, substring: 15 }),
    scoreField(doc?.specialty, q, { exact: 70, whole: 40, prefix: 25, substring: 10 }),
    scoreField(doc?.area, q, { exact: 70, whole: 40, prefix: 25, substring: 10 }),
  );
}

function rankItems(items, scorer, query) {
  return items
    .map((item, index) => ({ item, index, score: scorer(item, query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => (b.score - a.score) || (a.index - b.index));
}

/**
 * Filter and rank homepage search results across symptoms, specialties, and doctors.
 * `bestMatch` is the single highest-scoring target to route to when the user clicks
 * Search or presses Enter without selecting a dropdown suggestion.
 */
export function rankHeroSearch(rawQuery, { symptoms = [], specialties = [], doctors = [] } = {}) {
  const q = normalize(rawQuery);
  if (!q) {
    return {
      filteredSymptoms: symptoms,
      filteredSpecialties: specialties,
      filteredDoctors: doctors,
      bestMatch: null,
    };
  }

  const rankedSymptoms = rankItems(symptoms, scoreSymptom, q);
  const rankedSpecialties = rankItems(specialties, scoreSpecialty, q);
  const rankedDoctors = rankItems(doctors, scoreDoctor, q);

  const candidates = [
    ...(rankedSymptoms[0]
      ? [{
          kind: 'symptom',
          priority: 3,
          score: rankedSymptoms[0].score,
          item: rankedSymptoms[0].item,
          specialty: rankedSymptoms[0].item.specialty,
        }]
      : []),
    ...(rankedSpecialties[0]
      ? [{
          kind: 'specialty',
          priority: 2,
          score: rankedSpecialties[0].score,
          item: rankedSpecialties[0].item,
          specialty: rankedSpecialties[0].item.name,
        }]
      : []),
    ...(rankedDoctors[0]
      ? [{
          kind: 'doctor',
          priority: 1,
          score: rankedDoctors[0].score,
          item: rankedDoctors[0].item,
          specialty: rankedDoctors[0].item.specialty,
        }]
      : []),
  ].sort((a, b) => (b.score - a.score) || (b.priority - a.priority));

  return {
    filteredSymptoms: rankedSymptoms.map((entry) => entry.item),
    filteredSpecialties: rankedSpecialties.map((entry) => entry.item),
    filteredDoctors: rankedDoctors.map((entry) => entry.item),
    bestMatch: candidates[0] || null,
  };
}
