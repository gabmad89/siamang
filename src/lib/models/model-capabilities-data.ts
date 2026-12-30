// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// GENERATED from the provider docs (reviewed on 11/11/2026: 46 video pages + 36 image pages) + verified manual adjustments.
// Kling 2.6/3.0/Omni/O1 don't have "resolution": quality is set with mode (std 720p · pro 1080p · 4k); here they're listed as resolutions for the UI.
// eslint-disable
import type { CapabilityEntry } from "./model-capabilities";

export const CAPABILITY_ENTRIES: CapabilityEntry[] = [
 {
  "kind": "video",
  "models": [
   "seedance-1-0-pro-quality"
  ],
  "family": "seedance",
  "docUrl": "",
  "image": {
   "max": 2,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame"
   ]
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 2,
   "max": 12
  },
  "defaultDuration": 5,
  "resolutions": [
   "480p",
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4",
   "21:9"
  ],
  "audioOut": "no",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "firstLastFrame"
  ],
  "bestFor": "quality"
 },
 {
  "kind": "video",
  "models": [
   "seedance-1-0-pro-fast"
  ],
  "family": "seedance",
  "docUrl": "",
  "image": {
   "max": 1,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame"
   ]
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 2,
   "max": 12
  },
  "defaultDuration": 5,
  "resolutions": [
   "480p",
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4",
   "21:9"
  ],
  "audioOut": "no",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "fastDrafts"
 },
 {
  "kind": "video",
  "models": [
   "seedance-1-5-pro"
  ],
  "family": "seedance",
  "docUrl": "",
  "image": {
   "max": 2,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame"
   ]
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 4,
   "max": 12
  },
  "defaultDuration": 5,
  "resolutions": [
   "480p",
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4",
   "21:9"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "firstLastFrame"
  ],
  "bestFor": "cinematicI2v"
 },
 {
  "kind": "video",
  "models": [
   "seedance-2.0",
   "seedance-2.0-face",
   "seedance-2-0"
  ],
  "family": "seedance",
  "docUrl": "",
  "image": {
   "max": 9,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame",
    "reference_image"
   ]
  },
  "video": {
   "max": 3,
   "minSeconds": 1.8,
   "maxSeconds": 15.2,
   "formats": [],
   "maxMB": null
  },
  "audio": {
   "max": 3,
   "maxSeconds": 15,
   "formats": []
  },
  "durations": null,
  "durationRange": {
   "min": 4,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "480p",
   "720p",
   "1080p",
   "4k"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4",
   "21:9",
   "adaptive"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "firstLastFrame"
  ],
  "bestFor": "multiRef"
 },
 {
  "kind": "video",
  "models": [
   "seedance-2.0-fast",
   "seedance-2.0-mini",
   "seedance-2.0-fast-face"
  ],
  "family": "seedance",
  "docUrl": "",
  "image": {
   "max": 9,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame",
    "reference_image"
   ]
  },
  "video": {
   "max": 3,
   "minSeconds": 1.8,
   "maxSeconds": 15.2,
   "formats": [],
   "maxMB": null
  },
  "audio": {
   "max": 3,
   "maxSeconds": 15,
   "formats": []
  },
  "durations": null,
  "durationRange": {
   "min": 4,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "480p",
   "720p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4",
   "21:9",
   "adaptive"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "firstLastFrame"
  ],
  "bestFor": "fastDrafts"
 },
 {
  "kind": "video",
  "models": [
   "seedance-2.5"
  ],
  "family": "seedance",
  "docUrl": "",
  "image": {
   "max": 30,
   "minPx": 300,
   "maxPx": 6000,
   "maxMB": 30,
   "formats": [
    "jpeg",
    "png",
    "webp",
    "bmp",
    "tiff",
    "gif",
    "heic",
    "heif"
   ],
   "roles": [
    "first_frame",
    "last_frame",
    "reference_image"
   ]
  },
  "video": {
   "max": 10,
   "minSeconds": 2,
   "maxSeconds": 30,
   "formats": [
    "mp4",
    "mov"
   ],
   "maxMB": 200
  },
  "audio": {
   "max": 10,
   "maxSeconds": 30,
   "formats": [
    "wav",
    "mp3"
   ]
  },
  "durations": null,
  "durationRange": {
   "min": 4,
   "max": 30
  },
  "defaultDuration": 5,
  "resolutions": [
   "480p",
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "4:3",
   "1:1",
   "3:4",
   "9:16",
   "21:9",
   "adaptive"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "firstLastFrame"
  ],
  "bestFor": "multiRef"
 },
 {
  "kind": "video",
  "models": [
   "kling-v4"
  ],
  "family": "klingV4",
  "docUrl": "",
  "image": {
   "max": 10,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame",
    "keyframe",
    "reference_image"
   ]
  },
  "video": {
   "max": 5,
   "minSeconds": 3,
   "maxSeconds": 30,
   "formats": [],
   "maxMB": null
  },
  "audio": {
   "max": 3,
   "maxSeconds": 30,
   "formats": []
  },
  "durations": null,
  "durationRange": {
   "min": 3,
   "max": 30
  },
  "defaultDuration": 5,
  "resolutions": [
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "21:9",
   "auto"
  ],
  "audioOut": "yes",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage",
   "aspectFollowsVideo",
   "durationFollowsVideo",
   "firstLastFrame",
   "keepOriginalAudio"
  ],
  "bestFor": "longShots"
 },
 {
  "kind": "video",
  "models": [
   "kling-v4-flash"
  ],
  "family": "klingV4",
  "docUrl": "",
  "image": {
   "max": 10,
   "minPx": 300,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "reference_image"
   ]
  },
  "video": {
   "max": 5,
   "minSeconds": 3,
   "maxSeconds": 20,
   "formats": [
    "mp4",
    "mov"
   ],
   "maxMB": null
  },
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 3,
   "max": 20
  },
  "defaultDuration": 5,
  "resolutions": [
   "720p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "21:9",
   "auto"
  ],
  "audioOut": "yes",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage",
   "aspectFollowsVideo",
   "durationFollowsVideo"
  ],
  "bestFor": "fastDrafts"
 },
 {
  "kind": "video",
  "models": [
   "kling-3.0-turbo"
  ],
  "family": "kling",
  "docUrl": "",
  "image": {
   "max": 1,
   "minPx": 300,
   "maxPx": null,
   "maxMB": 50,
   "formats": [
    "jpg",
    "jpeg",
    "png"
   ],
   "roles": [
    "first_frame"
   ]
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 3,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1"
  ],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "cinematicI2v"
 },
 {
  "kind": "video",
  "models": [
   "kling-v2-6"
  ],
  "family": "kling",
  "docUrl": "",
  "image": {
   "max": 2,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame"
   ]
  },
  "video": null,
  "audio": null,
  "durations": [
   5,
   10
  ],
  "durationRange": null,
  "defaultDuration": 5,
  "resolutions": [
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage",
   "firstLastFrame"
  ],
  "bestFor": "cinematicI2v"
 },
 {
  "kind": "video",
  "models": [
   "kling-v2-6-motion-control",
   "kling-v3-motion-control"
  ],
  "family": "klingMotion",
  "docUrl": "",
  "image": {
   "max": 1,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "reference"
   ]
  },
  "video": {
   "max": 1,
   "minSeconds": 3,
   "maxSeconds": 30,
   "formats": [
    "mp4",
    "mov"
   ],
   "maxMB": 100
  },
  "audio": null,
  "durations": null,
  "durationRange": null,
  "defaultDuration": null,
  "resolutions": [],
  "aspectRatios": [],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "durationFollowsVideo",
   "keepOriginalAudio"
  ],
  "bestFor": "motionControl"
 },
 {
  "kind": "video",
  "models": [
   "kling-v3"
  ],
  "family": "kling",
  "docUrl": "",
  "image": {
   "max": 2,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame",
    "element"
   ]
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 3,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "720p",
   "1080p",
   "4k"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage",
   "elementSubject",
   "firstLastFrame"
  ],
  "bestFor": "cinematicI2v"
 },
 {
  "kind": "video",
  "models": [
   "kling-v3-omni"
  ],
  "family": "klingOmni",
  "docUrl": "",
  "image": {
   "max": null,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame",
    "reference",
    "element"
   ]
  },
  "video": {
   "max": 1,
   "minSeconds": 3,
   "maxSeconds": 10,
   "formats": [
    "mp4",
    "mov"
   ],
   "maxMB": 200
  },
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 3,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "720p",
   "1080p",
   "4k"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage",
   "audioIgnoredWithVideo",
   "durationFollowsVideo",
   "elementSubject",
   "firstFrontal",
   "imageTokens"
  ],
  "bestFor": "characterSwap"
 },
 {
  "kind": "video",
  "models": [
   "kling-video-o1"
  ],
  "family": "klingOmni",
  "docUrl": "",
  "image": {
   "max": 2,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame",
    "reference"
   ]
  },
  "video": {
   "max": 1,
   "minSeconds": 3,
   "maxSeconds": 10,
   "formats": [
    "mp4",
    "mov"
   ],
   "maxMB": 200
  },
  "audio": null,
  "durations": [
   5,
   10
  ],
  "durationRange": null,
  "defaultDuration": 5,
  "resolutions": [
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1"
  ],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage",
   "durationFollowsVideo",
   "imageTokens"
  ],
  "bestFor": "videoEditGeneral"
 },
 {
  "kind": "video",
  "models": [
   "veo3.1-fast",
   "veo3.1-fast-ext"
  ],
  "family": "veo",
  "docUrl": "",
  "image": {
   "max": 3,
   "minPx": null,
   "maxPx": null,
   "maxMB": 10,
   "formats": [
    "jpeg",
    "jpg",
    "png",
    "webp"
   ],
   "roles": [
    "first_frame",
    "last_frame",
    "reference"
   ]
  },
  "video": null,
  "audio": null,
  "durations": [
   8
  ],
  "durationRange": null,
  "defaultDuration": 8,
  "resolutions": [
   "720p",
   "1080p",
   "4k"
  ],
  "aspectRatios": [
   "16:9",
   "9:16"
  ],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "firstLastFrame",
   "fixedDuration"
  ],
  "bestFor": "quality"
 },
 {
  "kind": "video",
  "models": [
   "veo3.1-quality",
   "veo3.1-quality-ext"
  ],
  "family": "veo",
  "docUrl": "",
  "image": {
   "max": 3,
   "minPx": null,
   "maxPx": null,
   "maxMB": 10,
   "formats": [
    "jpeg",
    "jpg",
    "png",
    "webp"
   ],
   "roles": [
    "first_frame",
    "last_frame"
   ]
  },
  "video": null,
  "audio": null,
  "durations": [
   8
  ],
  "durationRange": null,
  "defaultDuration": 8,
  "resolutions": [
   "720p",
   "1080p",
   "4k"
  ],
  "aspectRatios": [
   "16:9",
   "9:16"
  ],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "firstLastFrame",
   "fixedDuration"
  ],
  "bestFor": "quality"
 },
 {
  "kind": "video",
  "models": [
   "veo3.1-lite",
   "veo3.1-lite-ext"
  ],
  "family": "veo",
  "docUrl": "",
  "image": null,
  "video": null,
  "audio": null,
  "durations": [
   8
  ],
  "durationRange": null,
  "defaultDuration": 8,
  "resolutions": [
   "720p",
   "1080p",
   "4k"
  ],
  "aspectRatios": [
   "16:9",
   "9:16"
  ],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "fixedDuration"
  ],
  "bestFor": "fastDrafts"
 },
 {
  "kind": "video",
  "models": [
   "veo3.1-fast-official",
   "veo3.1-quality-official"
  ],
  "family": "veo",
  "docUrl": "",
  "image": {
   "max": 2,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame"
   ]
  },
  "video": null,
  "audio": null,
  "durations": [
   4,
   6,
   8
  ],
  "durationRange": null,
  "defaultDuration": 8,
  "resolutions": [
   "720p",
   "1080p",
   "4K"
  ],
  "aspectRatios": [
   "16:9",
   "9:16"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "firstLastFrame"
  ],
  "bestFor": "quality"
 },
 {
  "kind": "video",
  "models": [
   "wan2.5-preview"
  ],
  "family": "wan",
  "docUrl": "",
  "image": {
   "max": 1,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame"
   ]
  },
  "video": null,
  "audio": {
   "max": 1,
   "maxSeconds": 30,
   "formats": [
    "wav",
    "mp3"
   ]
  },
  "durations": [
   5,
   10
  ],
  "durationRange": null,
  "defaultDuration": 5,
  "resolutions": [
   "480p",
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4"
  ],
  "audioOut": "yes",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "cinematicI2v"
 },
 {
  "kind": "video",
  "models": [
   "wan2.6"
  ],
  "family": "wan",
  "docUrl": "",
  "image": {
   "max": 1,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame"
   ]
  },
  "video": null,
  "audio": {
   "max": 1,
   "maxSeconds": null,
   "formats": []
  },
  "durations": [
   5,
   10,
   15
  ],
  "durationRange": null,
  "defaultDuration": 5,
  "resolutions": [
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "cinematicI2v"
 },
 {
  "kind": "video",
  "models": [
   "wan2.6-i2v-flash"
  ],
  "family": "wan",
  "docUrl": "",
  "image": {
   "max": 1,
   "minPx": 240,
   "maxPx": 8000,
   "maxMB": 10,
   "formats": [
    "jpeg",
    "jpg",
    "png",
    "bmp",
    "webp"
   ],
   "roles": [
    "first_frame"
   ]
  },
  "video": null,
  "audio": {
   "max": 1,
   "maxSeconds": 30,
   "formats": [
    "wav",
    "mp3"
   ]
  },
  "durations": null,
  "durationRange": {
   "min": 2,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "720p",
   "1080p"
  ],
  "aspectRatios": [],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "cinematicI2v"
 },
 {
  "kind": "video",
  "models": [
   "wan2.6-i2v"
  ],
  "family": "wan",
  "docUrl": "",
  "image": {
   "max": 1,
   "minPx": 240,
   "maxPx": 8000,
   "maxMB": 10,
   "formats": [
    "jpeg",
    "jpg",
    "png",
    "bmp",
    "webp"
   ],
   "roles": [
    "first_frame"
   ]
  },
  "video": null,
  "audio": {
   "max": 1,
   "maxSeconds": 30,
   "formats": [
    "wav",
    "mp3"
   ]
  },
  "durations": null,
  "durationRange": {
   "min": 2,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "720p",
   "1080p"
  ],
  "aspectRatios": [],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "cinematicI2v"
 },
 {
  "kind": "video",
  "models": [
   "wan2.7"
  ],
  "family": "wan",
  "docUrl": "",
  "image": {
   "max": 2,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame"
   ]
  },
  "video": {
   "max": 1,
   "minSeconds": 2,
   "maxSeconds": 10,
   "formats": [
    "mp4",
    "mov"
   ],
   "maxMB": 100
  },
  "audio": {
   "max": 1,
   "maxSeconds": 30,
   "formats": [
    "wav",
    "mp3"
   ]
  },
  "durations": null,
  "durationRange": {
   "min": 2,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "720P",
   "1080P"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4"
  ],
  "audioOut": null,
  "lipSync": "partial",
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage",
   "firstLastFrame",
   "lipSyncDriving"
  ],
  "bestFor": "cinematicI2v"
 },
 {
  "kind": "video",
  "models": [
   "wan2.7-r2v"
  ],
  "family": "wanR2v",
  "docUrl": "",
  "image": {
   "max": 5,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "reference_image",
    "first_frame"
   ]
  },
  "video": {
   "max": 5,
   "minSeconds": 1,
   "maxSeconds": 30,
   "formats": [
    "mp4",
    "mov"
   ],
   "maxMB": 100
  },
  "audio": {
   "max": null,
   "maxSeconds": null,
   "formats": []
  },
  "durations": null,
  "durationRange": {
   "min": 2,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "720P",
   "1080P"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4"
  ],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage",
   "referenceVoice"
  ],
  "bestFor": "referenceToVideo"
 },
 {
  "kind": "video",
  "models": [
   "wan2.7-videoedit"
  ],
  "family": "wanEdit",
  "docUrl": "",
  "image": {
   "max": 4,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "reference"
   ]
  },
  "video": {
   "max": 1,
   "minSeconds": 2,
   "maxSeconds": 10,
   "formats": [
    "mp4",
    "mov"
   ],
   "maxMB": 100
  },
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 2,
   "max": 10
  },
  "defaultDuration": 0,
  "resolutions": [
   "720P",
   "1080P"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4"
  ],
  "audioOut": "yes",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsVideo",
   "durationFollowsVideo",
   "keepOriginalAudio",
   "styleAndClothes"
  ],
  "bestFor": "videoEditStyle"
 },
 {
  "kind": "video",
  "models": [
   "wan3.0-video",
   "wan3.0-video-prime"
  ],
  "family": "wan3",
  "docUrl": "",
  "image": {
   "max": 10,
   "minPx": 240,
   "maxPx": 8000,
   "maxMB": 20,
   "formats": [
    "jpeg",
    "jpg",
    "png",
    "bmp",
    "webp"
   ],
   "roles": [
    "first_frame",
    "last_frame",
    "reference_image"
   ]
  },
  "video": {
   "max": 5,
   "minSeconds": 1,
   "maxSeconds": 15,
   "formats": [
    "mp4",
    "mov"
   ],
   "maxMB": 100
  },
  "audio": {
   "max": 5,
   "maxSeconds": 15,
   "formats": [
    "wav",
    "mp3"
   ]
  },
  "durations": null,
  "durationRange": {
   "min": 2,
   "max": 30
  },
  "defaultDuration": 5,
  "resolutions": [
   "480P",
   "720P",
   "1080P"
  ],
  "aspectRatios": [
   "adaptive",
   "16:9",
   "4:3",
   "1:1",
   "3:4",
   "9:16"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "firstLastFrame"
  ],
  "bestFor": "multiRef"
 },
 {
  "kind": "video",
  "models": [
   "viduq3"
  ],
  "family": "vidu",
  "docUrl": "",
  "image": {
   "max": 7,
   "minPx": 128,
   "maxPx": null,
   "maxMB": 50,
   "formats": [
    "png",
    "jpeg",
    "jpg",
    "webp"
   ],
   "roles": [
    "reference"
   ]
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 3,
   "max": 16
  },
  "defaultDuration": 5,
  "resolutions": [
   "540p",
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4"
  ],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "multiRef"
 },
 {
  "kind": "video",
  "models": [
   "viduq3-mix"
  ],
  "family": "vidu",
  "docUrl": "",
  "image": {
   "max": 7,
   "minPx": 128,
   "maxPx": null,
   "maxMB": 50,
   "formats": [
    "png",
    "jpeg",
    "jpg",
    "webp"
   ],
   "roles": [
    "reference"
   ]
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 1,
   "max": 16
  },
  "defaultDuration": 5,
  "resolutions": [
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4"
  ],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "multiRef"
 },
 {
  "kind": "video",
  "models": [
   "viduq3-pro",
   "viduq3-turbo"
  ],
  "family": "vidu",
  "docUrl": "",
  "image": {
   "max": 2,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame"
   ]
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 1,
   "max": 16
  },
  "defaultDuration": 5,
  "resolutions": [
   "540p",
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage",
   "firstLastFrame"
  ],
  "bestFor": "cinematicI2v"
 },
 {
  "kind": "video",
  "models": [
   "viduq4-preview"
  ],
  "family": "vidu",
  "docUrl": "",
  "image": {
   "max": 15,
   "minPx": null,
   "maxPx": null,
   "maxMB": 50,
   "formats": [
    "png",
    "jpeg",
    "jpg",
    "webp"
   ],
   "roles": [
    "first_frame",
    "reference_image"
   ]
  },
  "video": null,
  "audio": {
   "max": 3,
   "maxSeconds": 12,
   "formats": [
    "mp3"
   ]
  },
  "durations": null,
  "durationRange": {
   "min": 3,
   "max": 16
  },
  "defaultDuration": 5,
  "resolutions": [
   "540p",
   "720p",
   "1080p",
   "2K",
   "4K"
  ],
  "aspectRatios": [
   "1:1",
   "9:16",
   "16:9",
   "3:4",
   "4:3"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "referenceToVideo"
 },
 {
  "kind": "video",
  "models": [
   "pixverse-v6"
  ],
  "family": "pixverse",
  "docUrl": "",
  "image": {
   "max": 7,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame",
    "reference"
   ]
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 1,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "360p",
   "540p",
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "4:3",
   "1:1",
   "3:4",
   "9:16",
   "2:3",
   "3:2",
   "21:9"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage",
   "firstLastFrame"
  ],
  "bestFor": "fastDrafts"
 },
 {
  "kind": "video",
  "models": [
   "pixverse-v6-max"
  ],
  "family": "pixverse",
  "docUrl": "",
  "image": {
   "max": 1,
   "minPx": null,
   "maxPx": 10000,
   "maxMB": 20,
   "formats": [
    "jpeg",
    "png",
    "webp"
   ],
   "roles": [
    "first_frame"
   ]
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 1,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "360p",
   "540p",
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "4:3",
   "3:4",
   "1:1",
   "2:3",
   "3:2",
   "21:9"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "quality"
 },
 {
  "kind": "video",
  "models": [
   "skyreels-v4-fast",
   "skyreels-v4-std"
  ],
  "family": "skyreels",
  "docUrl": "",
  "image": {
   "max": null,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [
    "jpg",
    "jpeg",
    "png",
    "gif",
    "bmp"
   ],
   "roles": [
    "first_frame",
    "end_frame",
    "mid_frame",
    "reference",
    "grid"
   ]
  },
  "video": {
   "max": 1,
   "minSeconds": null,
   "maxSeconds": 15,
   "formats": [
    "mp4",
    "mov"
   ],
   "maxMB": null
  },
  "audio": {
   "max": 3,
   "maxSeconds": 15,
   "formats": []
  },
  "durations": null,
  "durationRange": {
   "min": 3,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "480p",
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "4:3",
   "1:1",
   "9:16",
   "3:4"
  ],
  "audioOut": "no",
  "lipSync": "documented",
  "maxCount": null,
  "transparent": null,
  "notes": [
   "durationFollowsVideo",
   "lipSyncOmni",
   "omniOrFrames"
  ],
  "bestFor": "videoEditGeneral"
 },
 {
  "kind": "video",
  "models": [
   "MiniMax-Hailuo-02"
  ],
  "family": "hailuo",
  "docUrl": "",
  "image": {
   "max": 2,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame"
   ]
  },
  "video": null,
  "audio": null,
  "durations": [
   5,
   10
  ],
  "durationRange": null,
  "defaultDuration": 5,
  "resolutions": [
   "512p",
   "768p",
   "1080p"
  ],
  "aspectRatios": [],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "firstLastFrame",
   "noAspectTextToVideo"
  ],
  "bestFor": "fastDrafts"
 },
 {
  "kind": "video",
  "models": [
   "MiniMax-Hailuo-2.3"
  ],
  "family": "hailuo",
  "docUrl": "",
  "image": {
   "max": 1,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame"
   ]
  },
  "video": null,
  "audio": null,
  "durations": [
   6,
   10
  ],
  "durationRange": null,
  "defaultDuration": 6,
  "resolutions": [
   "768p",
   "1080p"
  ],
  "aspectRatios": [],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage",
   "noAspectTextToVideo"
  ],
  "bestFor": "fastDrafts"
 },
 {
  "kind": "video",
  "models": [
   "MiniMax-Hailuo-2.3-Fast"
  ],
  "family": "hailuo",
  "docUrl": "",
  "image": {
   "max": 1,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame"
   ]
  },
  "video": null,
  "audio": null,
  "durations": [
   6,
   10
  ],
  "durationRange": null,
  "defaultDuration": 6,
  "resolutions": [
   "768p",
   "1080p"
  ],
  "aspectRatios": [],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "fastDrafts"
 },
 {
  "kind": "video",
  "models": [
   "MiniMax-H3"
  ],
  "family": "minimaxH3",
  "docUrl": "",
  "image": {
   "max": 9,
   "minPx": 256,
   "maxPx": 5760,
   "maxMB": 30,
   "formats": [
    "jpg",
    "jpeg",
    "png",
    "webp",
    "heic",
    "heif"
   ],
   "roles": [
    "first_frame",
    "last_frame",
    "reference_image"
   ]
  },
  "video": {
   "max": 3,
   "minSeconds": 2,
   "maxSeconds": 15,
   "formats": [
    "mp4",
    "mov"
   ],
   "maxMB": 50
  },
  "audio": {
   "max": 3,
   "maxSeconds": 15,
   "formats": [
    "wav",
    "mp3"
   ]
  },
  "durations": null,
  "durationRange": {
   "min": 4,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "2K",
   "768P"
  ],
  "aspectRatios": [
   "21:9",
   "16:9",
   "4:3",
   "1:1",
   "3:4",
   "9:16",
   "adaptive"
  ],
  "audioOut": "yes",
  "lipSync": "partial",
  "maxCount": null,
  "transparent": null,
  "notes": [
   "lipSyncVoiceRef"
  ],
  "bestFor": "multiRef"
 },
 {
  "kind": "video",
  "models": [
   "MiniMax-H3-Max"
  ],
  "family": "minimaxH3",
  "docUrl": "",
  "image": {
   "max": 9,
   "minPx": 256,
   "maxPx": 5760,
   "maxMB": 30,
   "formats": [
    "jpg",
    "jpeg",
    "png",
    "webp",
    "heic",
    "heif"
   ],
   "roles": [
    "first_frame",
    "last_frame",
    "reference_image"
   ]
  },
  "video": {
   "max": 3,
   "minSeconds": 2,
   "maxSeconds": 15,
   "formats": [
    "mp4",
    "mov"
   ],
   "maxMB": 50
  },
  "audio": {
   "max": 3,
   "maxSeconds": 15,
   "formats": [
    "wav",
    "mp3"
   ]
  },
  "durations": null,
  "durationRange": {
   "min": 5,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "480P",
   "768P",
   "1080P"
  ],
  "aspectRatios": [
   "21:9",
   "16:9",
   "4:3",
   "1:1",
   "3:4",
   "9:16",
   "adaptive"
  ],
  "audioOut": "yes",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "multiRef"
 },
 {
  "kind": "video",
  "models": [
   "MiniMax-H3-Context-IR"
  ],
  "family": "minimaxH3",
  "docUrl": "",
  "image": {
   "max": 9,
   "minPx": 256,
   "maxPx": 5760,
   "maxMB": 30,
   "formats": [
    "jpg",
    "jpeg",
    "png",
    "webp",
    "heic",
    "heif"
   ],
   "roles": [
    "first_frame",
    "last_frame",
    "reference_image"
   ]
  },
  "video": {
   "max": 3,
   "minSeconds": 2,
   "maxSeconds": 15,
   "formats": [],
   "maxMB": null
  },
  "audio": {
   "max": 3,
   "maxSeconds": null,
   "formats": []
  },
  "durations": null,
  "durationRange": {
   "min": 4,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4",
   "21:9"
  ],
  "audioOut": "no",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "multiRef"
 },
 {
  "kind": "video",
  "models": [
   "MiniMax-H3-Regeneration"
  ],
  "family": "minimaxH3",
  "docUrl": "",
  "image": null,
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "defaultDuration": null,
  "resolutions": [
   "2K"
  ],
  "aspectRatios": [],
  "audioOut": "yes",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "quality"
 },
 {
  "kind": "video",
  "models": [
   "happyhorse-1.0"
  ],
  "family": "happyhorse",
  "docUrl": "",
  "image": {
   "max": 9,
   "minPx": 300,
   "maxPx": null,
   "maxMB": 10,
   "formats": [
    "jpeg",
    "jpg",
    "png",
    "bmp",
    "webp"
   ],
   "roles": [
    "first_frame",
    "reference"
   ]
  },
  "video": {
   "max": 1,
   "minSeconds": 3,
   "maxSeconds": 60,
   "formats": [
    "mp4",
    "mov"
   ],
   "maxMB": 100
  },
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 3,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "720P",
   "1080P"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4"
  ],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage",
   "aspectFollowsVideo",
   "durationFollowsVideo",
   "keepOriginalAudio"
  ],
  "bestFor": "videoEditGeneral"
 },
 {
  "kind": "video",
  "models": [
   "happyhorse-1.1"
  ],
  "family": "happyhorse",
  "docUrl": "",
  "image": {
   "max": 9,
   "minPx": 300,
   "maxPx": null,
   "maxMB": 10,
   "formats": [
    "jpeg",
    "jpg",
    "png",
    "bmp",
    "webp"
   ],
   "roles": [
    "first_frame",
    "reference"
   ]
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 3,
   "max": 15
  },
  "defaultDuration": 5,
  "resolutions": [
   "720P",
   "1080P"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "4:3",
   "3:4"
  ],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "multiRef"
 },
 {
  "kind": "video",
  "models": [
   "gemini-omni-flash-preview"
  ],
  "family": "omniFlash",
  "docUrl": "",
  "image": {
   "max": 16,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [
    "jpeg",
    "png"
   ],
   "roles": [
    "reference"
   ]
  },
  "video": {
   "max": 1,
   "minSeconds": 1,
   "maxSeconds": 24,
   "formats": [],
   "maxMB": null
  },
  "audio": null,
  "durations": null,
  "durationRange": null,
  "defaultDuration": null,
  "resolutions": [
   "720p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16"
  ],
  "audioOut": "yes",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsVideo"
  ],
  "bestFor": "videoEditGeneral"
 },
 {
  "kind": "video",
  "models": [
   "gemini-omni-1.1-flash"
  ],
  "family": "omniFlash",
  "docUrl": "",
  "image": {
   "max": 10,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame",
    "reference"
   ]
  },
  "video": {
   "max": 1,
   "minSeconds": null,
   "maxSeconds": 10,
   "formats": [],
   "maxMB": null
  },
  "audio": null,
  "durations": null,
  "durationRange": null,
  "defaultDuration": null,
  "resolutions": [
   "360p",
   "720p",
   "1080p",
   "4k"
  ],
  "aspectRatios": [
   "16:9",
   "9:16"
  ],
  "audioOut": "yes",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsVideo",
   "firstLastFrame"
  ],
  "bestFor": "videoEditGeneral"
 },
 {
  "kind": "video",
  "models": [
   "gemini-omni-1.2-flash"
  ],
  "family": "omniFlash",
  "docUrl": "",
  "image": {
   "max": 10,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame",
    "reference"
   ]
  },
  "video": {
   "max": 1,
   "minSeconds": null,
   "maxSeconds": 15,
   "formats": [],
   "maxMB": null
  },
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 3,
   "max": 15
  },
  "defaultDuration": 10,
  "resolutions": [
   "360p",
   "720p",
   "1080p",
   "4k"
  ],
  "aspectRatios": [
   "16:9",
   "9:16"
  ],
  "audioOut": "yes",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsVideo",
   "durationFollowsVideo",
   "firstLastFrame"
  ],
  "bestFor": "videoEditGeneral"
 },
 {
  "kind": "video",
  "models": [
   "gemini-omni-1.2-flash-ext"
  ],
  "family": "omniFlash",
  "docUrl": "",
  "image": {
   "max": 10,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame",
    "reference"
   ]
  },
  "video": {
   "max": 1,
   "minSeconds": null,
   "maxSeconds": 15,
   "formats": [
    "mp4",
    "mov",
    "webm"
   ],
   "maxMB": 64
  },
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 3,
   "max": 15
  },
  "defaultDuration": 10,
  "resolutions": [
   "360p",
   "720p",
   "1080p",
   "4k"
  ],
  "aspectRatios": [
   "16:9",
   "9:16"
  ],
  "audioOut": "yes",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsVideo",
   "durationFollowsVideo",
   "firstLastFrame"
  ],
  "bestFor": "videoEditGeneral"
 },
 {
  "kind": "video",
  "models": [
   "gemini-omni-1.1-flash-ext",
   "Omni-Flash-Ext"
  ],
  "family": "omniFlash",
  "docUrl": "",
  "image": {
   "max": 3,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "reference"
   ]
  },
  "video": {
   "max": 1,
   "minSeconds": null,
   "maxSeconds": null,
   "formats": [],
   "maxMB": null
  },
  "audio": null,
  "durations": [
   4,
   6,
   8,
   10
  ],
  "durationRange": null,
  "defaultDuration": 6,
  "resolutions": [
   "360p",
   "720p",
   "1080p",
   "4k"
  ],
  "aspectRatios": [
   "16:9",
   "9:16"
  ],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "fastDrafts"
 },
 {
  "kind": "video",
  "models": [
   "muse-video-ext"
  ],
  "family": "muse",
  "docUrl": "",
  "image": {
   "max": 9,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [
    "png",
    "jpeg",
    "webp"
   ],
   "roles": [
    "reference"
   ]
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 2,
   "max": 10
  },
  "defaultDuration": 10,
  "resolutions": [
   "720p"
  ],
  "aspectRatios": [
   "1:1",
   "16:9",
   "9:16",
   "4:3",
   "3:4",
   "3:2",
   "2:3"
  ],
  "audioOut": "yes",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "fastDrafts"
 },
 {
  "kind": "video",
  "models": [
   "flux-3-video"
  ],
  "family": "fluxVideo",
  "docUrl": "",
  "image": {
   "max": 10,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "first_frame",
    "last_frame",
    "intermediate"
   ]
  },
  "video": {
   "max": 1,
   "minSeconds": null,
   "maxSeconds": null,
   "formats": [
    "mp4"
   ],
   "maxMB": null
  },
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 5,
   "max": 20
  },
  "defaultDuration": 5,
  "resolutions": [
   "hd",
   "fhd",
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "21:9",
   "2:1",
   "16:9",
   "4:3",
   "1:1",
   "3:4",
   "9:16",
   "auto"
  ],
  "audioOut": "optional",
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "firstLastFrame"
  ],
  "bestFor": "cinematicI2v"
 },
 {
  "kind": "video",
  "models": [
   "grok-imagine-video"
  ],
  "family": "grokVideo",
  "docUrl": "",
  "image": {
   "max": null,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "reference"
   ]
  },
  "video": {
   "max": 1,
   "minSeconds": null,
   "maxSeconds": null,
   "formats": [],
   "maxMB": null
  },
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 1,
   "max": 15
  },
  "defaultDuration": 8,
  "resolutions": [
   "480p",
   "720p"
  ],
  "aspectRatios": [
   "1:1",
   "16:9",
   "9:16",
   "4:3",
   "3:4",
   "3:2",
   "2:3"
  ],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "fastDrafts"
 },
 {
  "kind": "video",
  "models": [
   "grok-imagine-video-1.5"
  ],
  "family": "grokVideo",
  "docUrl": "",
  "image": {
   "max": null,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "reference"
   ]
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 1,
   "max": 15
  },
  "defaultDuration": 8,
  "resolutions": [
   "480p",
   "720p",
   "1080p"
  ],
  "aspectRatios": [
   "1:1",
   "16:9",
   "9:16",
   "4:3",
   "3:4",
   "3:2",
   "2:3"
  ],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "fastDrafts"
 },
 {
  "kind": "video",
  "models": [
   "grok-imagine-1.5-video-ext"
  ],
  "family": "grokVideo",
  "docUrl": "",
  "image": {
   "max": 7,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": [
    "reference"
   ]
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": {
   "min": 6,
   "max": 15
  },
  "defaultDuration": 6,
  "resolutions": [
   "480p",
   "720p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16",
   "1:1",
   "3:2",
   "2:3"
  ],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "fastDrafts"
 },
 {
  "kind": "video",
  "models": [
   "grok-imagine-1.0-video-gateway",
   "grok-imagine-1.5-video-gateway"
  ],
  "family": "grokVideo",
  "docUrl": "",
  "image": null,
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "defaultDuration": null,
  "resolutions": [],
  "aspectRatios": [],
  "audioOut": null,
  "lipSync": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "fastDrafts"
 },
 {
  "kind": "image",
  "models": [
   "flux-2-flex",
   "flux-2-pro",
   "flux-2-max"
  ],
  "family": "flux",
  "docUrl": "",
  "image": {
   "max": 8,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1MP",
   "2MP",
   "3MP",
   "4MP"
  ],
  "aspectRatios": [
   "1:1",
   "4:3",
   "3:4",
   "16:9",
   "9:16",
   "3:2",
   "2:3",
   "21:9",
   "9:21",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "imagePhoto"
 },
 {
  "kind": "image",
  "models": [
   "flux-3-image"
  ],
  "family": "flux",
  "docUrl": "",
  "image": {
   "max": 10,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "768sq",
   "1k",
   "1.5k",
   "2k",
   "4k"
  ],
  "aspectRatios": [
   "21:9",
   "2:1",
   "16:9",
   "3:2",
   "7:5",
   "4:3",
   "5:4",
   "1:1",
   "4:5",
   "3:4",
   "5:7",
   "2:3",
   "9:16",
   "1:2",
   "9:21",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "imageEditPrecise"
 },
 {
  "kind": "image",
  "models": [
   "flux-3-image-klein"
  ],
  "family": "flux",
  "docUrl": "",
  "image": {
   "max": 10,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "768sq",
   "1k",
   "1.5k",
   "2k",
   "4k"
  ],
  "aspectRatios": [
   "21:9",
   "2:1",
   "16:9",
   "3:2",
   "7:5",
   "4:3",
   "5:4",
   "1:1",
   "4:5",
   "3:4",
   "5:7",
   "2:3",
   "9:16",
   "1:2",
   "9:21",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "imageEditFast"
 },
 {
  "kind": "image",
  "models": [
   "flux-kontext-pro",
   "flux-kontext-max"
  ],
  "family": "fluxKontext",
  "docUrl": "",
  "image": {
   "max": 4,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [],
  "aspectRatios": [
   "1:1",
   "4:3",
   "3:4",
   "16:9",
   "9:16",
   "3:2",
   "2:3",
   "21:9",
   "9:21",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "imageEditPrecise"
 },
 {
  "kind": "image",
  "models": [
   "gemini-2.5-flash-image-preview",
   "nano-banana-ext",
   "gemini-2.5-flash-image-preview-official",
   "nano-banana"
  ],
  "family": "nanoBanana",
  "docUrl": "",
  "image": {
   "max": 14,
   "minPx": null,
   "maxPx": null,
   "maxMB": 10,
   "formats": [
    "jpeg",
    "jpg",
    "png",
    "webp"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K"
  ],
  "aspectRatios": [
   "auto",
   "1:1",
   "2:3",
   "3:2",
   "3:4",
   "4:3",
   "4:5",
   "5:4",
   "9:16",
   "16:9",
   "21:9"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": null,
  "notes": [],
  "bestFor": "imageEditFast"
 },
 {
  "kind": "image",
  "models": [
   "gemini-3-pro-image-preview",
   "nano-banana-pro-ext",
   "gemini-3-pro-image-preview-official",
   "nano-banana-pro"
  ],
  "family": "nanoBanana",
  "docUrl": "",
  "image": {
   "max": 14,
   "minPx": null,
   "maxPx": null,
   "maxMB": 30,
   "formats": [
    "jpeg",
    "jpg",
    "png",
    "webp"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "2K",
   "4K"
  ],
  "aspectRatios": [
   "auto",
   "1:1",
   "2:3",
   "3:2",
   "3:4",
   "4:3",
   "4:5",
   "5:4",
   "9:16",
   "16:9",
   "21:9"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": null,
  "notes": [],
  "bestFor": "imageEditFast"
 },
 {
  "kind": "image",
  "models": [
   "gemini-3.1-flash-image-preview",
   "nano-banana-2-ext",
   "gemini-3.1-flash-image-preview-official",
   "nano-banana-2"
  ],
  "family": "nanoBanana",
  "docUrl": "",
  "image": {
   "max": 14,
   "minPx": null,
   "maxPx": null,
   "maxMB": 10,
   "formats": [
    "jpeg",
    "png",
    "webp"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "0.5K",
   "1K",
   "2K",
   "4K"
  ],
  "aspectRatios": [
   "auto",
   "1:1",
   "3:2",
   "2:3",
   "4:3",
   "3:4",
   "16:9",
   "9:16",
   "5:4",
   "4:5",
   "21:9",
   "1:4",
   "4:1",
   "1:8",
   "8:1"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": null,
  "notes": [],
  "bestFor": "imageEditFast"
 },
 {
  "kind": "image",
  "models": [
   "gemini-3.1-flash-lite-image",
   "nano-banana-2-lite",
   "gemini-3.1-flash-lite-image-ext",
   "nano-banana-2-lite-ext"
  ],
  "family": "nanoBanana",
  "docUrl": "",
  "image": {
   "max": 14,
   "minPx": null,
   "maxPx": null,
   "maxMB": 10,
   "formats": [
    "jpeg",
    "png",
    "webp"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K"
  ],
  "aspectRatios": [
   "auto",
   "1:1",
   "3:2",
   "2:3",
   "4:3",
   "3:4",
   "16:9",
   "9:16",
   "5:4",
   "4:5",
   "21:9"
  ],
  "audioOut": null,
  "maxCount": 4,
  "transparent": null,
  "notes": [
   "imageTokens"
  ],
  "bestFor": "imageEditFast"
 },
 {
  "kind": "image",
  "models": [
   "gemini-nano-banana-2.1"
  ],
  "family": "nanoBanana",
  "docUrl": "",
  "image": {
   "max": null,
   "minPx": null,
   "maxPx": null,
   "maxMB": 20,
   "formats": [
    "png",
    "jpeg",
    "webp"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "2K",
   "4K"
  ],
  "aspectRatios": [
   "auto",
   "1:4",
   "4:1",
   "1:8",
   "8:1",
   "1:1",
   "2:3",
   "3:2",
   "3:4",
   "4:3",
   "4:5",
   "5:4",
   "9:16",
   "16:9",
   "21:9"
  ],
  "audioOut": null,
  "maxCount": 4,
  "transparent": null,
  "notes": [
   "aspectFollowsImage",
   "imageTokens"
  ],
  "bestFor": "imageEditFast"
 },
 {
  "kind": "image",
  "models": [
   "gemini-nano-banana-3"
  ],
  "family": "nanoBanana",
  "docUrl": "",
  "image": {
   "max": 14,
   "minPx": null,
   "maxPx": null,
   "maxMB": 20,
   "formats": [
    "png",
    "jpeg",
    "webp"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "2K",
   "4K",
   "8K"
  ],
  "aspectRatios": [
   "auto",
   "1:1",
   "2:3",
   "3:2",
   "3:4",
   "4:3",
   "4:5",
   "5:4",
   "9:16",
   "16:9",
   "21:9",
   "1:4",
   "4:1",
   "1:8",
   "8:1"
  ],
  "audioOut": null,
  "maxCount": 4,
  "transparent": true,
  "notes": [
   "imageTokens"
  ],
  "bestFor": "imageEditPrecise"
 },
 {
  "kind": "image",
  "models": [
   "nano-banana-3-ext",
   "gemini-nano-banana-3-ext"
  ],
  "family": "nanoBanana",
  "docUrl": "",
  "image": {
   "max": 14,
   "minPx": null,
   "maxPx": null,
   "maxMB": 10,
   "formats": [
    "png",
    "jpeg",
    "webp"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "2K",
   "4K",
   "8K"
  ],
  "aspectRatios": [
   "auto",
   "1:1",
   "2:3",
   "3:2",
   "3:4",
   "4:3",
   "4:5",
   "5:4",
   "9:16",
   "16:9",
   "21:9",
   "1:4",
   "4:1",
   "1:8",
   "8:1"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": true,
  "notes": [
   "imageTokens"
  ],
  "bestFor": "imageEditPrecise"
 },
 {
  "kind": "image",
  "models": [
   "gemini-nano-banana-2.1-ext"
  ],
  "family": "nanoBanana",
  "docUrl": "",
  "image": {
   "max": null,
   "minPx": null,
   "maxPx": null,
   "maxMB": 20,
   "formats": [
    "png",
    "jpeg",
    "webp"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "2K",
   "4K"
  ],
  "aspectRatios": [
   "auto",
   "1:4",
   "4:1",
   "1:8",
   "8:1",
   "1:1",
   "2:3",
   "3:2",
   "3:4",
   "4:3",
   "4:5",
   "5:4",
   "9:16",
   "16:9",
   "21:9"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "imageEditFast"
 },
 {
  "kind": "image",
  "models": [
   "gpt-image-1-official",
   "gpt-image-1.5-official"
  ],
  "family": "gptImage",
  "docUrl": "",
  "image": {
   "max": 15,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [],
  "aspectRatios": [
   "1:1",
   "3:2",
   "2:3"
  ],
  "audioOut": null,
  "maxCount": 4,
  "transparent": true,
  "notes": [],
  "bestFor": "imageEditPrecise"
 },
 {
  "kind": "image",
  "models": [
   "gpt-image-2-official"
  ],
  "family": "gptImage",
  "docUrl": "",
  "image": {
   "max": 16,
   "minPx": null,
   "maxPx": null,
   "maxMB": 20,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1k",
   "2k",
   "4k"
  ],
  "aspectRatios": [
   "auto",
   "1:1",
   "3:2",
   "2:3",
   "4:3",
   "3:4",
   "5:4",
   "4:5",
   "16:9",
   "9:16",
   "2:1",
   "1:2",
   "3:1",
   "1:3",
   "21:9",
   "9:21"
  ],
  "audioOut": null,
  "maxCount": 4,
  "transparent": true,
  "notes": [
   "imageTokens"
  ],
  "bestFor": "imageEditPrecise"
 },
 {
  "kind": "image",
  "models": [
   "gpt-image-2",
   "gpt-image-2-ext"
  ],
  "family": "gptImage",
  "docUrl": "",
  "image": {
   "max": 15,
   "minPx": null,
   "maxPx": null,
   "maxMB": 20,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1k",
   "2k",
   "4k"
  ],
  "aspectRatios": [
   "auto",
   "1:1",
   "3:2",
   "2:3",
   "4:3",
   "3:4",
   "5:4",
   "4:5",
   "16:9",
   "9:16",
   "2:1",
   "1:2",
   "3:1",
   "1:3",
   "21:9",
   "9:21"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": null,
  "notes": [],
  "bestFor": "imageEditPrecise"
 },
 {
  "kind": "image",
  "models": [
   "gpt-image-2.5-flare",
   "gpt-image-2.5-sunburst"
  ],
  "family": "gptImage",
  "docUrl": "",
  "image": {
   "max": 16,
   "minPx": null,
   "maxPx": null,
   "maxMB": 20,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1k",
   "2k",
   "4k"
  ],
  "aspectRatios": [
   "auto",
   "1:1",
   "3:2",
   "2:3",
   "4:3",
   "3:4",
   "5:4",
   "4:5",
   "16:9",
   "9:16",
   "2:1",
   "1:2",
   "21:9",
   "9:21",
   "3:1",
   "1:3"
  ],
  "audioOut": null,
  "maxCount": 4,
  "transparent": true,
  "notes": [
   "imageTokens"
  ],
  "bestFor": "imageEditPrecise"
 },
 {
  "kind": "image",
  "models": [
   "gpt-image-2.5-ext"
  ],
  "family": "gptImage",
  "docUrl": "",
  "image": {
   "max": 16,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "2K",
   "4K"
  ],
  "aspectRatios": [
   "auto",
   "1:1",
   "16:9",
   "9:16",
   "4:3",
   "3:4",
   "3:2",
   "2:3",
   "5:4",
   "4:5",
   "21:9"
  ],
  "audioOut": null,
  "maxCount": 4,
  "transparent": null,
  "notes": [],
  "bestFor": "imageEditPrecise"
 },
 {
  "kind": "image",
  "models": [
   "gpt-image-2.6-flare",
   "gpt-image-2.6-sunburst"
  ],
  "family": "gptImage",
  "docUrl": "",
  "image": {
   "max": 16,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1k",
   "2k",
   "4k"
  ],
  "aspectRatios": [
   "auto",
   "1:1",
   "3:2",
   "2:3",
   "4:3",
   "3:4",
   "5:4",
   "4:5",
   "16:9",
   "9:16",
   "2:1",
   "1:2",
   "21:9",
   "9:21",
   "3:1",
   "1:3"
  ],
  "audioOut": null,
  "maxCount": 4,
  "transparent": true,
  "notes": [
   "imageTokens"
  ],
  "bestFor": "imageText"
 },
 {
  "kind": "image",
  "models": [
   "gpt-image-2.6-ext"
  ],
  "family": "gptImage",
  "docUrl": "",
  "image": {
   "max": 16,
   "minPx": null,
   "maxPx": null,
   "maxMB": 20,
   "formats": [
    "png",
    "jpeg",
    "webp",
    "gif",
    "bmp"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1k",
   "2k",
   "4k"
  ],
  "aspectRatios": [
   "auto",
   "1:1",
   "3:2",
   "2:3",
   "4:3",
   "3:4",
   "5:4",
   "4:5",
   "16:9",
   "9:16",
   "21:9"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": false,
  "notes": [],
  "bestFor": "imageText"
 },
 {
  "kind": "image",
  "models": [
   "gpt-image-1",
   "gpt-image-1.5",
   "dall-e-3"
  ],
  "family": "gptImage",
  "docUrl": "",
  "image": null,
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [],
  "aspectRatios": [],
  "audioOut": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "imagePhoto"
 },
 {
  "kind": "image",
  "models": [
   "grok-imagine-2.0-ext"
  ],
  "family": "grokImage",
  "docUrl": "",
  "image": null,
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "quality"
  ],
  "aspectRatios": [
   "1:1",
   "2:3",
   "3:2",
   "3:4",
   "4:3",
   "9:16",
   "16:9"
  ],
  "audioOut": null,
  "maxCount": 12,
  "transparent": null,
  "notes": [],
  "bestFor": "imageBatch"
 },
 {
  "kind": "image",
  "models": [
   "grok-imagine-image-2.0"
  ],
  "family": "grokImage",
  "docUrl": "",
  "image": {
   "max": 3,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1k",
   "2k"
  ],
  "aspectRatios": [
   "1:1",
   "3:4",
   "4:3",
   "9:16",
   "16:9",
   "2:3",
   "3:2",
   "9:19.5",
   "19.5:9",
   "9:20",
   "20:9",
   "1:2",
   "2:1",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 10,
  "transparent": null,
  "notes": [],
  "bestFor": "imageBatch"
 },
 {
  "kind": "image",
  "models": [
   "grok-imagine-image"
  ],
  "family": "grokImage",
  "docUrl": "",
  "image": {
   "max": 5,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1k",
   "2k"
  ],
  "aspectRatios": [
   "1:1",
   "3:4",
   "4:3",
   "9:16",
   "16:9",
   "2:3",
   "3:2",
   "9:19.5",
   "19.5:9",
   "9:20",
   "20:9",
   "1:2",
   "2:1",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 10,
  "transparent": null,
  "notes": [],
  "bestFor": "imageBatch"
 },
 {
  "kind": "image",
  "models": [
   "grok-imagine-image-quality"
  ],
  "family": "grokImage",
  "docUrl": "",
  "image": {
   "max": 3,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1k",
   "2k"
  ],
  "aspectRatios": [
   "1:1",
   "3:4",
   "4:3",
   "9:16",
   "16:9",
   "2:3",
   "3:2",
   "9:19.5",
   "19.5:9",
   "9:20",
   "20:9",
   "1:2",
   "2:1",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 10,
  "transparent": null,
  "notes": [],
  "bestFor": "imageBatch"
 },
 {
  "kind": "image",
  "models": [
   "grok-imagine-1.5-gateway",
   "grok-imagine-1.5-ext"
  ],
  "family": "grokImage",
  "docUrl": "",
  "image": {
   "max": 5,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [],
  "aspectRatios": [
   "1:1",
   "16:9",
   "9:16",
   "3:2",
   "2:3"
  ],
  "audioOut": null,
  "maxCount": 10,
  "transparent": null,
  "notes": [],
  "bestFor": "imageBatch"
 },
 {
  "kind": "image",
  "models": [
   "grok-imagine-1.5-edit-gateway",
   "grok-imagine-1.0-gateway",
   "grok-imagine-1.0-edit-gateway"
  ],
  "family": "grokImage",
  "docUrl": "",
  "image": null,
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [],
  "aspectRatios": [],
  "audioOut": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "imageBatch"
 },
 {
  "kind": "image",
  "models": [
   "hy-image-v3.5-preview"
  ],
  "family": "hunyuan",
  "docUrl": "",
  "image": {
   "max": 5,
   "minPx": null,
   "maxPx": null,
   "maxMB": 7,
   "formats": [
    "jpeg",
    "png",
    "webp"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "2K",
   "4K"
  ],
  "aspectRatios": [
   "1:1",
   "2:3",
   "3:2",
   "3:4",
   "4:3",
   "4:5",
   "5:4",
   "9:16",
   "16:9",
   "21:9",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "imagePhoto"
 },
 {
  "kind": "image",
  "models": [
   "imagen-4.0-gateway"
  ],
  "family": "imagen",
  "docUrl": "",
  "image": null,
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [],
  "aspectRatios": [
   "1:1",
   "4:3",
   "3:4",
   "16:9",
   "9:16"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": null,
  "notes": [],
  "bestFor": "imagePhoto"
 },
 {
  "kind": "image",
  "models": [
   "mai-image-2.6",
   "mai-image-2.6-flash"
  ],
  "family": "mai",
  "docUrl": "",
  "image": {
   "max": 5,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [
    "jpeg",
    "png",
    "webp",
    "gif"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "2K"
  ],
  "aspectRatios": [
   "1:1",
   "4:3",
   "3:4",
   "3:2",
   "2:3",
   "16:9",
   "9:16",
   "2:1",
   "1:2",
   "21:9",
   "9:21",
   "4:1",
   "1:4",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": false,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "imagePhoto"
 },
 {
  "kind": "image",
  "models": [
   "midjourney"
  ],
  "family": "midjourney",
  "docUrl": "",
  "image": {
   "max": null,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [],
  "aspectRatios": [],
  "audioOut": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "imageArt"
 },
 {
  "kind": "image",
  "models": [
   "muse-image-ext"
  ],
  "family": "muse",
  "docUrl": "",
  "image": {
   "max": 9,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [
    "png",
    "jpeg",
    "webp"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [],
  "aspectRatios": [
   "1:1",
   "16:9",
   "9:16",
   "4:3",
   "3:4",
   "3:2",
   "2:3",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "imageEditFast"
 },
 {
  "kind": "image",
  "models": [
   "qwen-image-3.0",
   "qwen-image-3.0-pro"
  ],
  "family": "qwen",
  "docUrl": "",
  "image": {
   "max": 3,
   "minPx": 384,
   "maxPx": 2048,
   "maxMB": 10,
   "formats": [
    "jpg",
    "jpeg",
    "png",
    "bmp",
    "tiff",
    "webp",
    "gif"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "2K"
  ],
  "aspectRatios": [
   "1:1",
   "4:3",
   "3:4",
   "16:9",
   "9:16",
   "3:2",
   "2:3"
  ],
  "audioOut": null,
  "maxCount": 6,
  "transparent": null,
  "notes": [],
  "bestFor": "imageText"
 },
 {
  "kind": "image",
  "models": [
   "qwen-image-2.0",
   "qwen-image-2.0-pro"
  ],
  "family": "qwen",
  "docUrl": "",
  "image": {
   "max": null,
   "minPx": null,
   "maxPx": null,
   "maxMB": null,
   "formats": [],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "2K"
  ],
  "aspectRatios": [
   "1:1",
   "4:3",
   "3:4",
   "16:9",
   "9:16",
   "3:2",
   "2:3"
  ],
  "audioOut": null,
  "maxCount": 6,
  "transparent": null,
  "notes": [],
  "bestFor": "imageText"
 },
 {
  "kind": "image",
  "models": [
   "seedream-4.5",
   "Seedream-4.5",
   "seedream-4-5"
  ],
  "family": "seedream",
  "docUrl": "",
  "image": {
   "max": 14,
   "minPx": 15,
   "maxPx": null,
   "maxMB": 10,
   "formats": [
    "jpeg",
    "png"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "2K",
   "4K"
  ],
  "aspectRatios": [
   "1:1",
   "4:3",
   "3:4",
   "16:9",
   "9:16",
   "3:2",
   "2:3",
   "2:1",
   "1:2",
   "21:9",
   "9:21",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 15,
  "transparent": null,
  "notes": [],
  "bestFor": "imageBatch"
 },
 {
  "kind": "image",
  "models": [
   "seedream-4.0",
   "seedream-4-0",
   "Seedream-4.0"
  ],
  "family": "seedream",
  "docUrl": "",
  "image": {
   "max": 14,
   "minPx": 15,
   "maxPx": null,
   "maxMB": 10,
   "formats": [
    "jpeg",
    "png"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "2K",
   "4K"
  ],
  "aspectRatios": [
   "1:1",
   "4:3",
   "3:4",
   "16:9",
   "9:16",
   "3:2",
   "2:3",
   "2:1",
   "1:2",
   "21:9",
   "9:21",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 15,
  "transparent": null,
  "notes": [],
  "bestFor": "imageBatch"
 },
 {
  "kind": "image",
  "models": [
   "seedream-5-0-lite",
   "seedream-5.0-lite",
   "Seedream-5.0-lite"
  ],
  "family": "seedream",
  "docUrl": "",
  "image": {
   "max": 14,
   "minPx": 15,
   "maxPx": null,
   "maxMB": 10,
   "formats": [
    "jpeg",
    "png"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "2K",
   "3K",
   "4K"
  ],
  "aspectRatios": [
   "1:1",
   "4:3",
   "3:4",
   "16:9",
   "9:16",
   "3:2",
   "2:3",
   "2:1",
   "1:2",
   "21:9",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 15,
  "transparent": null,
  "notes": [],
  "bestFor": "imageBatch"
 },
 {
  "kind": "image",
  "models": [
   "seedream-5-0-pro",
   "seedream-5.0-pro"
  ],
  "family": "seedream",
  "docUrl": "",
  "image": {
   "max": 10,
   "minPx": 15,
   "maxPx": null,
   "maxMB": 30,
   "formats": [
    "jpeg",
    "png",
    "webp",
    "bmp",
    "tiff",
    "gif",
    "heic",
    "heif"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "1.5K",
   "2K"
  ],
  "aspectRatios": [
   "1:1",
   "4:3",
   "3:4",
   "16:9",
   "9:16",
   "3:2",
   "2:3",
   "2:1",
   "1:2",
   "21:9",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": true,
  "notes": [],
  "bestFor": "imageText"
 },
 {
  "kind": "image",
  "models": [
   "seedream-5-0-flash"
  ],
  "family": "seedream",
  "docUrl": "",
  "image": {
   "max": 10,
   "minPx": 15,
   "maxPx": null,
   "maxMB": 30,
   "formats": [
    "jpeg",
    "png",
    "webp",
    "bmp",
    "tiff",
    "gif",
    "heic",
    "heif"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "1.5K",
   "2K"
  ],
  "aspectRatios": [
   "1:1",
   "4:3",
   "3:4",
   "16:9",
   "9:16",
   "3:2",
   "2:3",
   "2:1",
   "1:2",
   "21:9",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": true,
  "notes": [],
  "bestFor": "imageEditFast"
 },
 {
  "kind": "image",
  "models": [
   "seedream-5-5"
  ],
  "family": "seedream",
  "docUrl": "",
  "image": {
   "max": 10,
   "minPx": null,
   "maxPx": null,
   "maxMB": 30,
   "formats": [
    "jpeg",
    "png",
    "webp",
    "bmp",
    "tiff",
    "gif",
    "heic",
    "heif"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "1.5K",
   "2K"
  ],
  "aspectRatios": [
   "1:1",
   "4:3",
   "3:4",
   "16:9",
   "9:16",
   "3:2",
   "2:3",
   "21:9",
   "2:1",
   "1:2",
   "auto"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": true,
  "notes": [],
  "bestFor": "quality"
 },
 {
  "kind": "image",
  "models": [
   "wan2.7-image-pro"
  ],
  "family": "wanImage",
  "docUrl": "",
  "image": {
   "max": 9,
   "minPx": 240,
   "maxPx": 8000,
   "maxMB": 20,
   "formats": [
    "jpeg",
    "png",
    "webp",
    "bmp"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "2K",
   "4K"
  ],
  "aspectRatios": [
   "1:1",
   "16:9",
   "9:16",
   "4:3",
   "3:4",
   "3:2",
   "2:3"
  ],
  "audioOut": null,
  "maxCount": 4,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "imageBatch"
 },
 {
  "kind": "image",
  "models": [
   "wan2.7-image"
  ],
  "family": "wanImage",
  "docUrl": "",
  "image": {
   "max": 9,
   "minPx": 240,
   "maxPx": 8000,
   "maxMB": 20,
   "formats": [
    "jpeg",
    "png",
    "webp",
    "bmp"
   ],
   "roles": []
  },
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "2K"
  ],
  "aspectRatios": [
   "1:1",
   "16:9",
   "9:16",
   "4:3",
   "3:4",
   "3:2",
   "2:3"
  ],
  "audioOut": null,
  "maxCount": 4,
  "transparent": null,
  "notes": [
   "aspectFollowsImage"
  ],
  "bestFor": "imageBatch"
 },
 {
  "kind": "image",
  "models": [
   "z-image-turbo"
  ],
  "family": "zImage",
  "docUrl": "",
  "image": null,
  "video": null,
  "audio": null,
  "durations": null,
  "durationRange": null,
  "resolutions": [
   "1K",
   "2K"
  ],
  "aspectRatios": [
   "1:1",
   "4:3",
   "3:4",
   "16:9",
   "9:16",
   "3:2",
   "2:3"
  ],
  "audioOut": null,
  "maxCount": 1,
  "transparent": null,
  "notes": [],
  "bestFor": "imagePhoto"
 },
 {
  "kind": "video",
  "models": [
   "sora-2",
   "sora-2-pro"
  ],
  "family": "sora",
  "docUrl": "",
  "image": {
   "max": 1,
   "minPx": null,
   "maxPx": null,
   "maxMB": 10,
   "formats": [
    "jpeg",
    "jpg",
    "png",
    "webp"
   ],
   "roles": [
    "reference"
   ]
  },
  "video": null,
  "audio": null,
  "durations": [
   4,
   8,
   12,
   16,
   20
  ],
  "durationRange": null,
  "resolutions": [
   "720p",
   "1024p",
   "1080p"
  ],
  "aspectRatios": [
   "16:9",
   "9:16"
  ],
  "audioOut": null,
  "maxCount": null,
  "transparent": null,
  "notes": [],
  "bestFor": "quality"
 }
];
