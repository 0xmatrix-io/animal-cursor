#!/bin/sh
# Source and license in SOURCE.md. Pass the high quality preview of Kitten meows.
set -eu
cd "$(dirname "$0")"
src=${1:-field/476918.mp3}
cut_call() {
  ffmpeg -hide_banner -loglevel error -y -ss "$1" -i "$src" -t 0.650 \
    -af "highpass=f=120,volume=$2dB,afade=t=in:d=0.012,afade=t=out:st=0.575:d=0.075" \
    -ar 48000 -ac 1 -c:a pcm_s16le -bitexact "$3"
}
cut_call 5.990 -0.4 meow.wav
cut_call 4.900 -1.8 meow2.wav
