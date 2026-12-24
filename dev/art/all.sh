#!/bin/bash
cd "$(dirname "$0")"; mkdir -p fin out; [ -x render ] || swiftc -O render.swift -o render; export STRIP=240
one(){ n=$1; v=$2; o=$3; w=$4; h=$5; spp=$6; shift 6; [ -f fin/$o.png ] && return; for t in 1 2 3; do ./render $n out/f.f32 $w $h $spp $v && break; done; python3 grade.py out/f.f32 $w $h fin/$o.png "$@"; }
W="1440 960"
one court 0 court $W 500 exp=1.1; one track 0 track $W 400 exp=1.1; one swim 0 swim $W 300 exp=.8; one disco 0 disco $W 400 exp=1.15
one lanterns 0 lanterns $W 300; one gallery 0 gallery $W 400 exp=1.15; one books 0 books $W 350 exp=1.2; one books 1 books2 $W 350 exp=1.2
one bulbs 0 bulbs $W 300 exp=1.1; one boxes 0 boxes $W 300; STRIP=100 one road 0 road $W 160 exp=1.15; STRIP=120 one circuit 0 circuit $W 220 exp=1.25; STRIP=120 one circuit 1 circuit2 $W 220 exp=1.25
STRIP=120 one bonfire 0 bonfire $W 220 exp=1.05; for i in 1 2 3 4 5 6; do DEFS="#define ITEM $i" STRIP=120 one merch 0 reward$i 960 720 260 exp=1.15; done
STRIP=64 one donuts 0 donuts $W 170 exp=1.05; STRIP=100 one stage 0 stage $W 260 exp=1.25; STRIP=100 one stage 1 stage2 $W 260 exp=1.25
DEFS="#define LAMP 26.;#define TAIL 1.5" STRIP=48 one lot 0 lot 1400 1200 170 exp=1.35
STRIP=48 one snow 0 snow $W 110 exp=.95
python3 cars.py && python3 export.py
