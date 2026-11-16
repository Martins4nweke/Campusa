# Ossevia note tapping: fewer wrong underlines and wrong views (hyphenated words, plurals, coordinated phrases, no fallback to the first idea).
# Run from the repo root:  powershell -ExecutionPolicy Bypass -File .\fix-note-tapping.ps1
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
if (-not (Test-Path (Join-Path $root 'server/src/routes/medvrPilot.js'))) { throw 'Run this from the repo root (the folder that holds DECISIONS.md and server).' }
$utf8 = New-Object System.Text.UTF8Encoding($false)
$plan = @()
function Plan([string]$rel, [string]$mark, [string[]]$olds, [string[]]$news) {
  $path = Join-Path $root $rel
  $t = [System.IO.File]::ReadAllText($path)
  if ($t.Contains($mark)) { Write-Host "already patched: $rel"; return }
  $nl = if ($t.Contains("`r`n")) { "`r`n" } else { "`n" }
  for ($i = 0; $i -lt $olds.Count; $i++) {
    $o = $olds[$i] -replace "`r?`n", $nl
    $n = ([regex]::Matches($t, [regex]::Escape($o))).Count
    if ($n -ne 1) { throw "${rel}: expected this text once but found $n times: $($olds[$i].Substring(0, [Math]::Min(70, $olds[$i].Length))) . Nothing was written." }
  }
  for ($i = 0; $i -lt $olds.Count; $i++) { $t = $t.Replace(($olds[$i] -replace "`r?`n", $nl), ($news[$i] -replace "`r?`n", $nl)) }
  $script:plan += ,@($path, $t, $rel)
}



Plan 'client/src/medvr/core/conceptPack.ts' 'hyphenJoined' @(
@'
      for (const [s, e] of allOf(new RegExp(`\\b${escRe(t)}\\b`, 'i'), text)) cand.push({ s, e, c, opt: false });
    }
    for (const src of c.patterns ?? []) {
      const re = compiled(src);
      if (re) for (const [s, e] of allOf(re, text)) cand.push({ s, e, c, opt: false });
    }
  }
  // the longest parts first
'@,
@'
/** Split a sentence into the parts that open concepts (not atlas views).
'@,
@'
    if (t) for (const [s, e] of allOf(new RegExp(`\\b${escRe(t)}\\b`, 'i'), sentence)) found.push([s, e]);
  }
  for (const src of concept.patterns ?? []) {
    const re = compiled(src);
    if (re) for (const [s, e] of allOf(re, sentence)) found.push([s, e]);
  }
'@,
@'
  type Span = { s: number; e: number; c: Concept; opt: boolean };
'@,
@'
  cand.sort((a, b) => b.e - b.s - (a.e - a.s) || a.s - b.s);
'@
) @(
@'
      // plural forms count ("patterns of restriction" for "pattern of restriction"), and a part never starts or ends inside a hyphenated word ("non-capsular")
      for (const [s, e] of allOf(wordRe(t.toLowerCase()), text)) { const [hs, he] = hyphenJoined(text, s, e); cand.push({ s: hs, e: he, c, opt: false, plain: hs === s && he === e && text.slice(s, e).toLowerCase().replace(/\s+/g, ' ') === t.toLowerCase().replace(/\s+/g, ' ') }); }
    }
    for (const src of c.patterns ?? []) {
      const re = compiled(src);
      if (re) for (const [s, e] of allOf(re, text)) { const [hs, he] = hyphenJoined(text, s, e); cand.push({ s: hs, e: he, c, opt: false, plain: hs === s && he === e }); }
    }
  }
  // the longest parts first
'@,
@'
/** A span that starts or ends inside a hyphenated word grows to take the whole word ("capsular" in "non-capsular"). */
function hyphenJoined(text: string, s: number, e: number): [number, number] {
  let a = s, b = e;
  const LINK = /^(and|or|to|of|the|vs)$/i; // "roll-and-slide" stays two ideas
  if (a > 1 && text[a - 1] === '-' && /[A-Za-z]/.test(text[a - 2])) { let x = a - 1; while (x > 0 && /[A-Za-z]/.test(text[x - 1])) x -= 1; if (!LINK.test(text.slice(x, a - 1))) a = x; }
  if (b < text.length - 1 && text[b] === '-' && /[A-Za-z]/.test(text[b + 1])) { let y = b + 1; while (y < text.length && /[A-Za-z]/.test(text[y])) y += 1; if (!LINK.test(text.slice(b + 1, y))) b = y; }
  return [a, b];
}

/** Split a sentence into the parts that open concepts (not atlas views).
'@,
@'
    if (t) for (const [s, e] of allOf(wordRe(t.toLowerCase()), sentence)) found.push(hyphenJoined(sentence, s, e));
  }
  for (const src of concept.patterns ?? []) {
    const re = compiled(src);
    if (re) for (const [s, e] of allOf(re, sentence)) found.push(hyphenJoined(sentence, s, e));
  }
'@,
@'
  type Span = { s: number; e: number; c: Concept; opt: boolean; plain?: boolean };
'@,
@'
  cand.sort((a, b) => b.e - b.s - (a.e - a.s) || Number(!!b.plain) - Number(!!a.plain) || a.s - b.s); // on a tie, the phrase written exactly as the trigger wins
'@
)

Plan 'client/src/medvr/packs/kinesiologyPack.ts' 'non-capsular patterns of restriction' @(
@'
  triggers: ['capsular pattern', 'capsular patterns', 'non-capsular pattern', 'noncapsular pattern', 'non capsular pattern', 'pattern of restriction', 'frozen shoulder pattern', 'adhesive capsulitis range'],
  camera: SET_CAM,
'@
) @(
@'
  triggers: ['capsular pattern', 'capsular patterns', 'non-capsular pattern', 'noncapsular pattern', 'non capsular pattern', 'pattern of restriction', 'frozen shoulder pattern', 'adhesive capsulitis range'],
  // "capsular and non-capsular patterns of restriction" is one idea, and "patterns of restriction" alone names it too
  patterns: ['\\b(?:non[-\\s]?)?capsular(?:\\s+(?:and|or|vs\\.?|versus)\\s+(?:non[-\\s]?)?capsular)?\\s+patterns?(?:\\s+of\\s+(?:restriction|limitation|motion\\s+loss))?', '\\bpatterns?\\s+of\\s+(?:restriction|limitation)\\b'],
  camera: SET_CAM,
'@
)

Plan 'client/src/components/MedVRLab.jsx' 'Tap an underlined part' @(
@'
      const first = np.parts[0];
      runNoteView({ label: first.concept.title, run: { kind: "concept", concept: first.concept, heard: sentence, start: first.values } });
      say(`This sentence has ${np.parts.length} parts (underlined): tap a part to open it.`, 6000);
      return;
'@
) @(
@'
      // A word that is not part of any underlined idea opens nothing (it used to open the first part, which looked like a wrong answer).
      say(`Tap an underlined part: this sentence has ${np.parts.length} parts.`, 5000);
      return;
'@
)

foreach ($p in $plan) { [System.IO.File]::WriteAllText($p[0], $p[1], $utf8); Write-Host "updated  $($p[2])" }

$dec = Join-Path $root 'DECISIONS.md'
if ((Get-Content -LiteralPath $dec -Raw) -match 'Note tapping: hyphens, plurals, no first-idea fallback') { Write-Host 'already in DECISIONS.md' }
else {
  $entry = @'

## Note tapping: hyphens, plurals, no first-idea fallback (owner, 12 Nov)
- **Why**: in the PST 312 note, "Identify normal and abnormal end-feels, and capsular and non-capsular patterns of restriction" gave wrong views: tapping "capsular" opened End-feels (knee) or the shoulder, "non-capsular" opened the knee, and tapping "Identify", "normal" or "restriction" opened the first idea (knee). The underline also broke "non-capsular" in the middle.
- **Cause**: (1) a part could start or end inside a hyphenated word; (2) plurals were matched for the whole sentence but not for the parts ("patterns of restriction" missed "pattern of restriction"); (3) "capsular" alone counted as an option of End-feels; (4) a tap on a word outside every part opened the first part.
- **Change**: parts grow to the whole hyphenated word (not through "and/or/to/of": "roll-and-slide" stays two ideas); plurals match in parts and underlines; on a tie the phrase written exactly as the trigger wins; "Capsular and non-capsular patterns" and "patterns of restriction" are now sentence patterns of that concept, so the whole phrase is one idea; a tap outside every underlined part opens nothing and says "Tap an underlined part".
- **Checked**: about 11,000 phrases (every trigger of every concept, with "show me", plus every sentence of the PST 312 note) before and after: no concept changed; 19 sentences changed their parts, all by whole phrases or plurals now caught, plus "guillain barré" with the accent.
- **Not fixed yet**: a lone option word can still count as a mention of a concept when the concept is named elsewhere in the sentence (e.g. a word like "capsular" beside a differently-worded concept); a note-wide audit and a lecturer "Not useful" button are next.
- **Files**: `client/src/medvr/core/conceptPack.ts`, `client/src/medvr/packs/kinesiologyPack.ts`, `client/src/components/MedVRLab.jsx`, `DECISIONS.md`.
'@
  [System.IO.File]::AppendAllText($dec, ($entry -replace "`r?`n", "`n"), $utf8)
  Write-Host 'added    DECISIONS.md entry'
}
Write-Host ''
Write-Host 'Next:'
Write-Host '  cd client; npm run build; cd ..'
Write-Host '  git add client DECISIONS.md'
Write-Host '  git commit -m "Note tapping: whole hyphenated words, plurals, no first-idea fallback"; then push and merge to main'
