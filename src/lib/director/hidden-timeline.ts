// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// 1.9.168 · There is no hidden editor anymore: the Timeline is the simple assembler and its API (lib/montage/api.ts) works
// directly on the saved projects, without an iframe. The name is kept so as not to touch anyone using it.
import { montageApi } from "@/lib/montage/api";
import type { DirectorTimelineApi } from "@/stores/use-director-store";

export function getHiddenTimelineApi(): Promise<DirectorTimelineApi> {
    return Promise.resolve(montageApi);
}
