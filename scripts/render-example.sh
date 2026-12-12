#!/usr/bin/env bash
# Render only the approved, checked packs for the two documented briefs.
set -euo pipefail
pack=$1
out=$2
case $(basename "$pack") in
 speaking) bg=background-paper; font=font-lexend; cue=turn-wood; music=study-warm; title='Your turn'; line='What helps you focus?';;
 explainer) bg=background-grid; font=font-inter; cue=beat-marker; music=night-pulse; title='Signal, not noise'; line='Start with one clear signal.';;
 *) echo 'Expected a verified pack named speaking or explainer' >&2; exit 2;;
esac
a=$pack/assets
args=()
if [[ -f "$a/recipe-countdown--v1.ffscript" ]]; then
  recipe=$(grep -v '^#' "$a/recipe-countdown--v1.ffscript")
else
  recipe=fade=t=in:d=0.15
fi
visual="[0:v]fps=30,drawtext=fontfile=$a/$font--v1.ttf:text='$title':x=(w-tw)/2:y=630:fontsize=102:fontcolor=white,drawtext=fontfile=$a/$font--v1.ttf:text='$line':x=(w-tw)/2:y=890:fontsize=52:fontcolor=0xe9e7df,$recipe[v]"
if [[ -f "$a/icon-scan-line--v1.svg" ]]; then
  args=(-i "$a/icon-scan-line--v1.svg")
  visual="[0:v]fps=30[bg];[3:v]fps=30,scale=110:110,format=rgba,negate=components=r+g+b[mark];[bg][mark]overlay=(W-w)/2:500,drawtext=fontfile=$a/$font--v1.ttf:text='$title':x=(w-tw)/2:y=630:fontsize=90:fontcolor=white,drawtext=fontfile=$a/$font--v1.ttf:text='$line':x=(w-tw)/2:y=890:fontsize=52:fontcolor=0xe9e7df,$recipe[v]"
fi
ffmpeg -nostdin -n -hide_banner -v error -filter_complex_threads 1 \
  -loop 1 -i "$a/$bg--v1.svg" -i "$a/$music--v1.wav" -i "$a/$cue--v1.wav" "${args[@]}" \
  -filter_complex "$visual;[1:a]volume=0.50,atrim=0:6,afade=t=out:st=5.7:d=0.3[bed];[2:a]adelay=1100:all=1[cue];[bed][cue]amix=inputs=2:duration=first:normalize=0[a]" \
  -map '[v]' -map '[a]' -t 6 -c:v libx264 -threads 2 -pix_fmt yuv420p -crf 22 -c:a aac -movflags +faststart "$out"
