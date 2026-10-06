# Varsitor - security hardening (2026-10-06)
# Adds sign-in / password-reset / sign-up rate limits and safety headers to the server,
# and safety headers to the website.
$ErrorActionPreference = "Stop"
$root = "C:\Users\USER\Projects\invigil-app"
Set-Location $root
function Fail($m) { Write-Host ("STOPPED: " + $m) -ForegroundColor Red; exit 1 }
function ReadProjFile($p) { [System.IO.File]::ReadAllText((Join-Path $root $p)) }
function WriteProjFile($p, $t) { [System.IO.File]::WriteAllText((Join-Path $root $p), $t, (New-Object System.Text.UTF8Encoding($false))) }
function DecodeText($s) { [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(($s -replace '\s',''))) }
$specText = DecodeText @'
W3siZmlsZSI6ICJzZXJ2ZXJcXHNyY1xcaW5kZXguanMiLCAiaGFzIjogIm1vdW50U2VjdXJpdHkiLCAiZWRpdHMiOiBbeyJwYXR0
ZXJuIjogImltcG9ydCBjb3JzIGZyb20gXCJjb3JzXCI7IiwgInRleHQiOiAiXG5pbXBvcnQgeyBtb3VudFNlY3VyaXR5IH0gZnJv
bSBcIi4vbGliL3NlY3VyaXR5LmpzXCI7In0sIHsicGF0dGVybiI6ICJhcHBcXC51c2VcXChleHByZXNzXFwuanNvblxcKFxceyBs
aW1pdDogXCIybWJcIiBcXH1cXClcXCk7IiwgInRleHQiOiAiXG5tb3VudFNlY3VyaXR5KGFwcCk7IC8vIHNlY3VyaXR5IGhlYWRl
cnMgKyBzaWduLWluIC8gcmVzZXQgLyBzaWduLXVwIHJhdGUgbGltaXRzIChsaWIvc2VjdXJpdHkuanMpIn1dfSwgeyJmaWxlIjog
ImNsaWVudFxcdmVyY2VsLmpzb24iLCAiaGFzIjogIlgtQ29udGVudC1UeXBlLU9wdGlvbnMiLCAiZWRpdHMiOiBbeyJwYXR0ZXJu
IjogIlxcQVxccypcXHtcXHMqXCJoZWFkZXJzXCI6XFxzKlxcWyIsICJ0ZXh0IjogIlxuICAgIHtcbiAgICAgIFwic291cmNlXCI6
IFwiLyguKilcIixcbiAgICAgIFwiaGVhZGVyc1wiOiBbXG4gICAgICAgIHsgXCJrZXlcIjogXCJYLUNvbnRlbnQtVHlwZS1PcHRp
b25zXCIsIFwidmFsdWVcIjogXCJub3NuaWZmXCIgfSxcbiAgICAgICAgeyBcImtleVwiOiBcIlgtRnJhbWUtT3B0aW9uc1wiLCBc
InZhbHVlXCI6IFwiREVOWVwiIH0sXG4gICAgICAgIHsgXCJrZXlcIjogXCJSZWZlcnJlci1Qb2xpY3lcIiwgXCJ2YWx1ZVwiOiBc
InN0cmljdC1vcmlnaW4td2hlbi1jcm9zcy1vcmlnaW5cIiB9LFxuICAgICAgICB7IFwia2V5XCI6IFwiUGVybWlzc2lvbnMtUG9s
aWN5XCIsIFwidmFsdWVcIjogXCJjYW1lcmE9KHNlbGYpLCBtaWNyb3Bob25lPShzZWxmKSwgZGlzcGxheS1jYXB0dXJlPShzZWxm
KSwgZ2VvbG9jYXRpb249KClcIiB9XG4gICAgICBdXG4gICAgfSwifV19XQ==
'@
$filesText = DecodeText @'
W3sicGF0aCI6ICJzZXJ2ZXJcXHNyY1xcbGliXFxzZWN1cml0eS5qcyIsICJiNjQiOiAiTHk4Z1FtRnphV01nY0hKdmRHVmpkR2x2
Ym5NZ1ptOXlJSFJvWlNCd2RXSnNhV01nUVZCSklDZ3lNREkyTFRFd0xUQTJLUzRnVG04Z1pYaDBjbUVnY0dGamEyRm5aWE1nYm1W
bFpHVmtMZ292THdvdkx5QWdMU0J6WldOMWNtbDBlVWhsWVdSbGNuTTZJSE4wWVc1a1lYSmtJR0p5YjNkelpYSXRjMkZtWlhSNUlH
aGxZV1JsY25NZ2IyNGdaWFpsY25rZ2NtVndiSGt1Q2k4dklDQXRJSEpoZEdWTWFXMXBkRG9nYzJ4dmQzTWdaRzkzYmlCbmRXVnpj
Mmx1WnlCdlppQndZWE56ZDI5eVpITWdZVzVrSUdac2IyOWtjeUJ2WmlCeVpYTmxkQ0JsYldGcGJITXVDaTh2SUNBZ0lGUm9aU0Jq
YjNWdWRDQnBjeUJyWlhCMElHbHVJRzFsYlc5eWVTd2djMjhnYVhRZ2NtVnpkR0Z5ZEhNZ2QyaGxiaUIwYUdVZ2MyVnlkbVZ5SUhK
bGMzUmhjblJ6Q2k4dklDQWdJQ2htYVc1bElHWnZjaUJ2Ym1VZ1VtVnVaR1Z5SUhObGNuWmxjaWt1SUV4dloybHVjeUJoY21VZ1ky
OTFiblJsWkNCd1pYSWdjR1Z5YzI5dUlFRk9SQ0J3WlhJS0x5OGdJQ0FnYVc1MFpYSnVaWFFnWVdSa2NtVnpjeXdnYzI4Z2IyNWxJ
R05zWVhOemNtOXZiU0J6YUdGeWFXNW5JRzl1WlNCWGFTMUdhU0JwY3lCdWIzUWdiRzlqYTJWa0lHOTFkQW92THlBZ0lDQmlaV05o
ZFhObElHRWdabVYzSUhOMGRXUmxiblJ6SUhSNWNHVmtJR0VnZDNKdmJtY2djR0Z6YzNkdmNtUXVDZ3BsZUhCdmNuUWdablZ1WTNS
cGIyNGdjMlZqZFhKcGRIbElaV0ZrWlhKektGOXlaWEVzSUhKbGN5d2dibVY0ZENrZ2V3b2dJSEpsY3k1elpYUklaV0ZrWlhJb0ls
Z3RRMjl1ZEdWdWRDMVVlWEJsTFU5d2RHbHZibk1pTENBaWJtOXpibWxtWmlJcE93b2dJSEpsY3k1elpYUklaV0ZrWlhJb0lsZ3RS
bkpoYldVdFQzQjBhVzl1Y3lJc0lDSkVSVTVaSWlrN0NpQWdjbVZ6TG5ObGRFaGxZV1JsY2lnaVVtVm1aWEp5WlhJdFVHOXNhV041
SWl3Z0ltNXZMWEpsWm1WeWNtVnlJaWs3Q2lBZ2NtVnpMbk5sZEVobFlXUmxjaWdpVTNSeWFXTjBMVlJ5WVc1emNHOXlkQzFUWldO
MWNtbDBlU0lzSUNKdFlYZ3RZV2RsUFRFMU5UVXlNREF3T3lCcGJtTnNkV1JsVTNWaVJHOXRZV2x1Y3lJcE93b2dJSEpsY3k1elpY
UklaV0ZrWlhJb0lsQmxjbTFwYzNOcGIyNXpMVkJ2YkdsamVTSXNJQ0pqWVcxbGNtRTlLQ2tzSUcxcFkzSnZjR2h2Ym1VOUtDa3NJ
R2RsYjJ4dlkyRjBhVzl1UFNncElpazdDaUFnYm1WNGRDZ3BPd3A5Q2dwamIyNXpkQ0JpZFdOclpYUnpJRDBnYm1WM0lFMWhjQ2dw
T3lBdkx5QnJaWGtnTFQ0Z2V5QmpiM1Z1ZEN3Z2NtVnpaWFJCZENCOUNncHpaWFJKYm5SbGNuWmhiQ2dvS1NBOVBpQjdDaUFnWTI5
dWMzUWdibTkzSUQwZ1JHRjBaUzV1YjNjb0tUc0tJQ0JtYjNJZ0tHTnZibk4wSUZ0ckxDQmlYU0J2WmlCaWRXTnJaWFJ6S1NCcFpp
QW9ZaTV5WlhObGRFRjBJRHc5SUc1dmR5a2dZblZqYTJWMGN5NWtaV3hsZEdVb2F5azdDbjBzSURZd1h6QXdNQ2t1ZFc1eVpXWW9L
VHNLQ21aMWJtTjBhVzl1SUdOc2FXVnVkRWx3S0hKbGNTa2dld29nSUhKbGRIVnliaUJ5WlhFdWFYQWdmSHdnS0hKbGNTNXpiMk5y
WlhRZ0ppWWdjbVZ4TG5OdlkydGxkQzV5WlcxdmRHVkJaR1J5WlhOektTQjhmQ0FpZFc1cmJtOTNiaUk3Q24wS0NpOHZJRzVoYldV
NklDQWdiR0ZpWld3Z1ptOXlJSFJvYVhNZ2JHbHRhWFFnS0d0bFpYQnpJR1JwWm1abGNtVnVkQ0JzYVcxcGRITWdZWEJoY25RcENp
OHZJRzFoZURvZ0lDQWdhRzkzSUcxaGJua2dkSEpwWlhNZ1lYSmxJR0ZzYkc5M1pXUWdhVzRnZEdobElIZHBibVJ2ZHdvdkx5QnRh
VzUxZEdWek9pQjNhVzVrYjNjZ2JHVnVaM1JvQ2k4dklIZG9iem9nSUNBZ2IzQjBhVzl1WVd3Z0tISmxjU2tnUFQ0Z2MzUnlhVzVu
TENCbExtY3VJSFJvWlNCbGJXRnBiQ0J2Y2lCdFlYUnlhV01nYm5WdFltVnlJSFI1Y0dWa0lHbHVDaTh2SUcxbGMzTmhaMlU2SUhk
b1lYUWdkR2hsSUhCbGNuTnZiaUJ6WldWeklIZG9aVzRnZEdobGVTQm9hWFFnZEdobElHeHBiV2wwQ21WNGNHOXlkQ0JtZFc1amRH
bHZiaUJ5WVhSbFRHbHRhWFFvZXlCdVlXMWxMQ0J0WVhnc0lHMXBiblYwWlhNc0lIZG9ieXdnYldWemMyRm5aU0I5S1NCN0NpQWdZ
Mjl1YzNRZ2QybHVaRzkzVFhNZ1BTQnRhVzUxZEdWeklDb2dOakJmTURBd093b2dJSEpsZEhWeWJpQm1kVzVqZEdsdmJpQnNhVzFw
ZEdWeUtISmxjU3dnY21WekxDQnVaWGgwS1NCN0NpQWdJQ0JzWlhRZ2FXUWdQU0FpSWpzS0lDQWdJSFJ5ZVNCN0NpQWdJQ0FnSUds
a0lEMGdkMmh2SUQ4Z1UzUnlhVzVuS0hkb2J5aHlaWEVwSUh4OElDSWlLUzUwY21sdEtDa3VkRzlNYjNkbGNrTmhjMlVvS1M1emJH
bGpaU2d3TENBeE1qQXBJRG9nSWlJN0NpQWdJQ0I5SUdOaGRHTm9JSHNLSUNBZ0lDQWdhV1FnUFNBaUlqc0tJQ0FnSUgwS0lDQWdJ
R052Ym5OMElHdGxlU0E5SUdBa2UyNWhiV1Y5ZkNSN1kyeHBaVzUwU1hBb2NtVnhLWDE4Skh0cFpIMWdPd29nSUNBZ1kyOXVjM1Fn
Ym05M0lEMGdSR0YwWlM1dWIzY29LVHNLSUNBZ0lHeGxkQ0JpSUQwZ1luVmphMlYwY3k1blpYUW9hMlY1S1RzS0lDQWdJR2xtSUNn
aFlpQjhmQ0JpTG5KbGMyVjBRWFFnUEQwZ2JtOTNLU0I3Q2lBZ0lDQWdJR0lnUFNCN0lHTnZkVzUwT2lBd0xDQnlaWE5sZEVGME9p
QnViM2NnS3lCM2FXNWtiM2ROY3lCOU93b2dJQ0FnSUNCaWRXTnJaWFJ6TG5ObGRDaHJaWGtzSUdJcE93b2dJQ0FnZlFvZ0lDQWdZ
aTVqYjNWdWRDQXJQU0F4T3dvZ0lDQWdhV1lnS0dJdVkyOTFiblFnUGlCdFlYZ3BJSHNLSUNBZ0lDQWdZMjl1YzNRZ2QyRnBkQ0E5
SUUxaGRHZ3ViV0Y0S0RFc0lFMWhkR2d1WTJWcGJDZ29ZaTV5WlhObGRFRjBJQzBnYm05M0tTQXZJRFl3WHpBd01Da3BPd29nSUNB
Z0lDQnlaWE11YzJWMFNHVmhaR1Z5S0NKU1pYUnllUzFCWm5SbGNpSXNJRk4wY21sdVp5aE5ZWFJvTG1ObGFXd29LR0l1Y21WelpY
UkJkQ0F0SUc1dmR5a2dMeUF4TURBd0tTa3BPd29nSUNBZ0lDQnlaWFIxY200Z2NtVnpDaUFnSUNBZ0lDQWdMbk4wWVhSMWN5ZzBN
amtwQ2lBZ0lDQWdJQ0FnTG1wemIyNG9leUJsY25KdmNqb2diV1Z6YzJGblpTQjhmQ0JnVkc5dklHMWhibmtnWVhSMFpXMXdkSE11
SUZCc1pXRnpaU0IzWVdsMElHRmliM1YwSUNSN2QyRnBkSDBnYldsdWRYUmxKSHQzWVdsMElEMDlQU0F4SUQ4Z0lpSWdPaUFpY3lK
OUlHRnVaQ0IwY25rZ1lXZGhhVzR1WUNCOUtUc0tJQ0FnSUgwS0lDQWdJRzVsZUhRb0tUc0tJQ0I5T3dwOUNncGpiMjV6ZENCaWIy
UjVJRDBnS0hKbGNTa2dQVDRnS0hKbGNTNWliMlI1SUNZbUlIUjVjR1Z2WmlCeVpYRXVZbTlrZVNBOVBUMGdJbTlpYW1WamRDSWdQ
eUJ5WlhFdVltOWtlU0E2SUh0OUtUc0tDaTh2SUUxdmRXNTBaV1FnYjI1alpTQnBiaUJwYm1SbGVDNXFjeXdnY21sbmFIUWdZV1ow
WlhJZ1pYaHdjbVZ6Y3k1cWMyOXVLQ2t1Q21WNGNHOXlkQ0JtZFc1amRHbHZiaUJ0YjNWdWRGTmxZM1Z5YVhSNUtHRndjQ2tnZXdv
Z0lHRndjQzVrYVhOaFlteGxLQ0o0TFhCdmQyVnlaV1F0WW5raUtUc0tJQ0JoY0hBdWMyVjBLQ0owY25WemRDQndjbTk0ZVNJc0lE
RXBPeUF2THlCU1pXNWtaWElnYzJsMGN5QnBiaUJtY205dWREb2dkWE5sSUhSb1pTQjJhWE5wZEc5eUozTWdjbVZoYkNCaFpHUnla
WE56Q2lBZ1lYQndMblZ6WlNoelpXTjFjbWwwZVVobFlXUmxjbk1wT3dvS0lDQmpiMjV6ZENCc2IyZHBibGRvYnlBOUlDaHlLU0E5
UGlCaWIyUjVLSElwTG1WdFlXbHNJSHg4SUdKdlpIa29jaWt1YldGMGNtbGpUblZ0WW1WeUlIeDhJQ0lpT3dvZ0lHTnZibk4wSUhO
c2IzY2dQU0FpVkc5dklHMWhibmtnYzJsbmJpMXBiaUJoZEhSbGJYQjBjeTRnVUd4bFlYTmxJSGRoYVhRZ01UVWdiV2x1ZFhSbGN5
QmhibVFnZEhKNUlHRm5ZV2x1TENCdmNpQjFjMlVnUm05eVoyOTBJSEJoYzNOM2IzSmtMaUk3Q2dvZ0lDOHZJRk5wWjI0dGFXNDZJ
RGdnZEhKcFpYTWdjR1Z5SUhCbGNuTnZiaUJ3WlhJZ01UVWdiV2x1ZFhSbGN5d2djR3gxY3lCaElHZGxibVZ5YjNWeklHTmhjQ0J3
WlhJZ1lXUmtjbVZ6Y3k0S0lDQm1iM0lnS0dOdmJuTjBJSEJoZEdnZ2IyWWdXeUl2WVhCcEwyRjFkR2d2Ykc5bmFXNGlMQ0FpTDJG
d2FTOXpkSFZrWlc1MEwyeHZaMmx1SWl3Z0lpOWhjR2t2WVhCd2JIa3ZPbk5vYjNKMEwyeHZaMmx1SWwwcElIc0tJQ0FnSUdGd2ND
NXdiM04wS0hCaGRHZ3NJSEpoZEdWTWFXMXBkQ2g3SUc1aGJXVTZJQ0pzYjJkcGJpMXdaWEp6YjI0aUxDQnRZWGc2SURnc0lHMXBi
blYwWlhNNklERTFMQ0IzYUc4NklHeHZaMmx1VjJodkxDQnRaWE56WVdkbE9pQnpiRzkzSUgwcEtUc0tJQ0FnSUdGd2NDNXdiM04w
S0hCaGRHZ3NJSEpoZEdWTWFXMXBkQ2g3SUc1aGJXVTZJQ0pzYjJkcGJpMXBjQ0lzSUcxaGVEb2dNekF3TENCdGFXNTFkR1Z6T2lB
eE5Td2diV1Z6YzJGblpUb2djMnh2ZHlCOUtTazdDaUFnZlFvS0lDQXZMeUJGYldGcGJITWdkR2hoZENCamIzVnNaQ0JpWlNCbWJH
OXZaR1ZrT2lCeVpYTmxkQ0JzYVc1cmN5d2djMmxuYmkxMWNDd2daR1Z0YnlCeVpYRjFaWE4wY3k0S0lDQmpiMjV6ZENCdFlXbHNW
Mmh2SUQwZ2JHOW5hVzVYYUc4N0NpQWdabTl5SUNoamIyNXpkQ0J3WVhSb0lHOW1JRnNpTDJGd2FTOWhkWFJvTDJadmNtZHZkQzF3
WVhOemQyOXlaQ0lzSUNJdllYQnBMM04wZFdSbGJuUXZabTl5WjI5MExYQmhjM04zYjNKa0lpd2dJaTloY0drdllYQndiSGt2T25O
b2IzSjBMMlp2Y21kdmRDMXdZWE56ZDI5eVpDSmRLU0I3Q2lBZ0lDQmhjSEF1Y0c5emRDaHdZWFJvTENCeVlYUmxUR2x0YVhRb2V5
QnVZVzFsT2lBaVptOXlaMjkwSWl3Z2JXRjRPaUExTENCdGFXNTFkR1Z6T2lBMk1Dd2dkMmh2T2lCdFlXbHNWMmh2TENCdFpYTnpZ
V2RsT2lBaVZHOXZJRzFoYm5rZ2NtVnpaWFFnY21WeGRXVnpkSE11SUZCc1pXRnpaU0IzWVdsMElHRnVJR2h2ZFhJZ1lXNWtJSFJ5
ZVNCaFoyRnBiaTRpSUgwcEtUc0tJQ0FnSUdGd2NDNXdiM04wS0hCaGRHZ3NJSEpoZEdWTWFXMXBkQ2g3SUc1aGJXVTZJQ0ptYjNK
bmIzUXRhWEFpTENCdFlYZzZJRFl3TENCdGFXNTFkR1Z6T2lBMk1Dd2diV1Z6YzJGblpUb2dJbFJ2YnlCdFlXNTVJSEpsYzJWMElI
SmxjWFZsYzNSeklHWnliMjBnZEdocGN5QnVaWFIzYjNKckxpQlFiR1ZoYzJVZ2RISjVJR0ZuWVdsdUlHeGhkR1Z5TGlJZ2ZTa3BP
d29nSUgwS0lDQm1iM0lnS0dOdmJuTjBJSEJoZEdnZ2IyWWdXeUl2WVhCcEwyRjFkR2d2Y21WelpYUXRjR0Z6YzNkdmNtUWlMQ0Fp
TDJGd2FTOXpkSFZrWlc1MEwzSmxjMlYwTFhCaGMzTjNiM0prSWl3Z0lpOWhjR2t2WVhCd2JIa3ZjbVZ6WlhRdGNHRnpjM2R2Y21R
aVhTa2dld29nSUNBZ1lYQndMbkJ2YzNRb2NHRjBhQ3dnY21GMFpVeHBiV2wwS0hzZ2JtRnRaVG9nSW5KbGMyVjBJaXdnYldGNE9p
QXhNQ3dnYldsdWRYUmxjem9nTmpBc0lHMWxjM05oWjJVNklDSlViMjhnYldGdWVTQmhkSFJsYlhCMGN5NGdVR3hsWVhObElIUnll
U0JoWjJGcGJpQnNZWFJsY2k0aUlIMHBLVHNLSUNCOUNpQWdabTl5SUNoamIyNXpkQ0J3WVhSb0lHOW1JRnNpTDJGd2FTOXpkR0Zt
Wmk5eVpXZHBjM1JsY2lJc0lDSXZZWEJwTDNOMGRXUmxiblF2Y21WbmFYTjBaWElpTENBaUwyRndhUzloY0hCc2VTODZjMmh2Y25R
dmNtVm5hWE4wWlhJaVhTa2dld29nSUNBZ1lYQndMbkJ2YzNRb2NHRjBhQ3dnY21GMFpVeHBiV2wwS0hzZ2JtRnRaVG9nSW5KbFoy
bHpkR1Z5SWl3Z2JXRjRPaUF6TUN3Z2JXbHVkWFJsY3pvZ05qQXNJRzFsYzNOaFoyVTZJQ0pVYjI4Z2JXRnVlU0J6YVdkdUxYVndJ
R0YwZEdWdGNIUnpJR1p5YjIwZ2RHaHBjeUJ1WlhSM2IzSnJMaUJRYkdWaGMyVWdkSEo1SUdGbllXbHVJR3hoZEdWeUxpSWdmU2tw
T3dvZ0lIMEtJQ0JoY0hBdWNHOXpkQ2dpTDJGd2FTOWtaVzF2TFhKbGNYVmxjM1FpTENCeVlYUmxUR2x0YVhRb2V5QnVZVzFsT2lB
aVpHVnRieUlzSUcxaGVEb2dOU3dnYldsdWRYUmxjem9nTmpBc0lHMWxjM05oWjJVNklDSlVhR0Z1YTNNZ0xTQjNaU0JoYkhKbFlX
UjVJR2hoZG1VZ2VXOTFjaUJ5WlhGMVpYTjBMaUJRYkdWaGMyVWdkSEo1SUdGbllXbHVJR3hoZEdWeUxpSWdmU2twT3dwOUNnPT0i
fV0=
'@
$spec = @($specText | ConvertFrom-Json | ForEach-Object { $_ })
$newFiles = @($filesText | ConvertFrom-Json | ForEach-Object { $_ })
foreach ($s in $spec) { if (-not (Test-Path (Join-Path $root $s.file))) { Fail ($s.file + " not found - are you in the right project folder?") } }
foreach ($f in $newFiles) { $dir = Split-Path (Join-Path $root $f.path) -Parent; if (-not (Test-Path $dir)) { Fail ("Folder not found: " + $dir) } }
$bak = Join-Path $root ("bak-security-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
New-Item -ItemType Directory -Path $bak | Out-Null
foreach ($s in $spec) { Copy-Item (Join-Path $root $s.file) (Join-Path $bak ($s.file -replace '\\','_')) }
foreach ($f in $newFiles) { $full = Join-Path $root $f.path; if (Test-Path $full) { Copy-Item $full (Join-Path $bak ($f.path -replace '\\','_')) } }
$created = @()
try {
  foreach ($s in $spec) {
    $t = ReadProjFile $s.file
    if ($t.Contains($s.has)) { Write-Host ("already done: " + $s.file); continue }
    $crlf = $t.Contains("`r`n")
    foreach ($e in @($s.edits)) {
      $ms = [regex]::Matches($t, $e.pattern)
      if ($ms.Count -ne 1) { throw ($s.file + ": could not find the place to change (found " + $ms.Count + " matches). This file differs from what was expected.") }
      $m = $ms[0]
      $ins = $e.text
      if ($crlf) { $ins = $ins -replace "`r?`n", "`r`n" }
      if ($e.replace) { $t = $t.Substring(0, $m.Index) + $ins + $t.Substring($m.Index + $m.Length) }
      else { $t = $t.Substring(0, $m.Index + $m.Length) + $ins + $t.Substring($m.Index + $m.Length) }
    }
    WriteProjFile $s.file $t
    Write-Host ("updated: " + $s.file)
  }
  foreach ($f in $newFiles) {
    $full = Join-Path $root $f.path
    $existed = Test-Path $full
    WriteProjFile $f.path (DecodeText $f.b64)
    if (-not $existed) { $created += $full }
    Write-Host ("written: " + $f.path)
  }
} catch {
  Write-Host ("ERROR: " + $_) -ForegroundColor Red
  foreach ($s in $spec) { Copy-Item (Join-Path $bak ($s.file -replace '\\','_')) (Join-Path $root $s.file) -Force }
  foreach ($f in $newFiles) { $b = Join-Path $bak ($f.path -replace '\\','_'); if (Test-Path $b) { Copy-Item $b (Join-Path $root $f.path) -Force } }
  foreach ($c in $created) { Remove-Item $c -Force }
  Write-Host "Rolled back. Nothing changed. Send this message to Claude." -ForegroundColor Yellow
  exit 1
}
Write-Host ""
Write-Host "SUCCESS. Next steps:" -ForegroundColor Green
Write-Host "  1) Remove-Item .\bak-*  -Recurse -Force" -ForegroundColor Green
Write-Host "  2) powershell -ExecutionPolicy Bypass -File .\pre-commit-check.ps1" -ForegroundColor Green
Write-Host "  3) git add -A ; git commit -m 'Security: rate limits and safety headers' ; git push" -ForegroundColor Green
