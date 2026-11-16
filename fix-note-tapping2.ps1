# Ossevia note tapping, round 2 (from the audit of PST 312): roll/slide/spin open their own views, no more angle=ankle or valgus=vagus, no more resistance=circuits, no stray brackets in underlines, no whole-sentence opening from one general word.
# Run from the repo root:  powershell -ExecutionPolicy Bypass -File .\fix-note-tapping2.ps1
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




Plan 'client/src/medvr/packs/kineElectroConcepts.ts' '''electrical resistance'', ''tissue resistance''' @(
@'
'voltage current resistance', 'electrical power', 'resistance', 'current'],
'@
) @(
@'
'voltage current resistance', 'electrical power', 'electrical resistance', 'tissue resistance'], // the bare words "resistance" and "current" opened this in any sentence ("the resistance felt by the examiner")
'@
)

Plan 'client/src/medvr/core/atlasQuery.ts' 'KEEP_WORDS' @(
@'
function fixAtlasTypos(text: string, index: AtlasIndex) {
'@,
@'
    if (known.has(w) || known.has(word.toLowerCase())) return word;
'@
) @(
@'
// Ordinary words that sit one letter from an anatomy name ("angle" and ankle, "valgus" and vagus, "corner" and cornea): never "corrected".
const KEEP_WORDS = new Set(['angle', 'angles', 'angled', 'valgus', 'varus', 'corner', 'corners', 'lateral', 'laterally']);
function fixAtlasTypos(text: string, index: AtlasIndex) {
'@,
@'
    if (known.has(w) || known.has(word.toLowerCase()) || KEEP_WORDS.has(w)) return word;
'@
)

Plan 'client/src/components/MedVRLab.jsx' 'sentence.trim().split(/\s+/).length > 3' @(
@'
        const lesson = !linked && a && weakMatch(PACK, found, sentence) ? undefined : found;
'@,
@'
    if (lesson && !linked && weakMatch(PACK, lesson, sentence)) {
      a = await askAtlas(sentence, { any: true });
      if (a) lesson = undefined;
    }
'@,
@'
            if (i + 1 < ws.length && ws[i + 1].w.length >= 4 && !NOISE.test(ws[i + 1].w)) tries.push([i, i + 1]);
'@
) @(
@'
        // A concept found only through one short general word ("work", "compare", "power") counts only for a short heading ("Gait"), not inside a long sentence.
        const lesson = !linked && found && weakMatch(PACK, found, sentence) && (a || sentence.trim().split(/\s+/).length > 3) ? undefined : found;
'@,
@'
    if (lesson && !linked && weakMatch(PACK, lesson, sentence)) {
      a = await askAtlas(sentence, { any: true });
      if (a || sentence.trim().split(/\s+/).length > 3) lesson = undefined;
    }
'@,
@'
            // two words are tried together only when plain space lies between them ("angle (degrees" is not a name)
            if (i + 1 < ws.length && ws[i + 1].w.length >= 4 && !NOISE.test(ws[i + 1].w) && /^\s+$/.test(sentence.slice(ws[i].e, ws[i + 1].s))) tries.push([i, i + 1]);
'@
)

Plan 'client/src/medvr/packs/kinesiologyPack.ts' '[''joint roll'', ''roll of the joint'', ''roll and slide''], [''\\b(rolls?|rolling)\\b'']' @(
@'
['joint roll', 'roll of the joint', 'roll and slide', 'roll, slide and spin', 'roll slide and spin'], ['\\broll\\b[^.]{0,25}\\bslid\\w+[^.]{0,25}\\bspin', '\\b(rolls?|rolling)\\b']
'@
) @(
@'
['joint roll', 'roll of the joint', 'roll and slide'], ['\\b(rolls?|rolling)\\b']
'@
)

foreach ($p in $plan) { [System.IO.File]::WriteAllText($p[0], $p[1], $utf8); Write-Host "updated  $($p[2])" }

$dec = Join-Path $root 'DECISIONS.md'
if ((Get-Content -LiteralPath $dec -Raw) -match 'Note tapping round 2: audit of PST 312') { Write-Host 'already in DECISIONS.md' }
else {
  $entry = @'

## Note tapping round 2: audit of PST 312 (owner, 12 Nov)
- **Why**: after round 1 the owner reported "roll, slide and spin" underlined as one phrase with all three words opening Roll. A deterministic audit of every sentence of the PST 312 note (parts, and what each underline probes in the atlas) found more of the same kind.
- **Fixed**: (1) "roll, slide and spin" is no longer one phrase; roll, slide and spin are three parts, each opening its own view. (2) "angle" no longer opens the ankle, "valgus"/"varus" no longer open the vagus nerve, "corner" no longer opens the cornea (the atlas's spelling correction skips these words). (3) the bare words "resistance" and "current" no longer open Basic circuits (it keeps "electrical resistance", "tissue resistance", Ohm's law, circuits). (4) two words are tried together only when plain space lies between them, so no more underlines like "angle (degrees". (5) a concept found only through one short general word ("work", "compare", "power", "gait") opens only for a short heading of 3 words or fewer, not inside a long sentence.
- **Tried and not applied**: two stricter rules for option words ("plane", "pain", "knee" counting as a concept when far from its name). Both also removed legitimate list taps ("Tendon reflexes: biceps, triceps", "Chest X-ray: PA, AP and lateral"), so they were left out. These cases go through "Check this note" and "Not useful" instead.
- **Known, not fixed**: "Roll and slide" as a pair still opens one view; "knee instability ... roll, slide" in one sentence opens the knee roll view for the whole stretch; "femoral epicondyles" opens the humerus epicondyles (the lower-limb atlas lacks them); option words such as "pain" and "plane" can still be underlined as a concept in some sentences.
- **Checked**: about 11,000 phrases before and after. Only the five changes above moved. No other concept changed.
- **Files**: `client/src/medvr/packs/kinesiologyPack.ts`, `client/src/medvr/packs/kineElectroConcepts.ts`, `client/src/medvr/core/atlasQuery.ts`, `client/src/components/MedVRLab.jsx`, `DECISIONS.md`.
'@
  [System.IO.File]::AppendAllText($dec, ($entry -replace "`r?`n", "`n"), $utf8)
  Write-Host 'added    DECISIONS.md entry'
}
Write-Host ''
Write-Host 'Next:'
Write-Host '  cd client; npm run build; cd ..'
Write-Host '  git add client DECISIONS.md'
Write-Host '  git commit -m "Note tapping round 2: roll/slide/spin, angle/valgus, resistance, brackets, weak sentence matches"; then push and merge to main'
