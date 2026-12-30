// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
import { nanoid } from "nanoid";

import i18n from "@/i18n";
import type { CanvasAgentOp } from "@/lib/canvas/canvas-agent-ops";
import { computeAutoLayout } from "@/lib/canvas/auto-layout";
import { audioMetadata } from "@/lib/canvas/canvas-node-factory";
import { audioContinuityCheck, buildAssemblyPlan, impactOfChange, requiredShotSeconds, voiceParamsFor, DELIVERY_PROFILES, DEFAULT_DELIVERY_PROFILE } from "@/lib/director/audio-plan";
import { describeQc, runShotQc } from "@/lib/director/continuity-check";
import { getHiddenTimelineApi } from "@/lib/director/hidden-timeline";
import { AUDIO_INPUT_MODEL_RE, nativeVoiceCapable, rankVideoModels, type ShotRequirements } from "@/lib/director/model-selection";
import { regenerateInPlaceOps } from "@/lib/director/regenerate-ops";
import { checkTimeline, readTimelineClips } from "@/lib/director/timeline-verify";
import { describeVoiceQc, findVoiceReviewModel, runVoiceQc } from "@/lib/director/voice-review";
import { findAudioCapabilities } from "@/lib/models/audio-capabilities";
import { findModelCapabilities, type ModelCapabilities } from "@/lib/models/model-capabilities";
import { embedsReferenceAudio, nativeLipSyncSeconds, pickNativeLipSyncModel } from "@/lib/models/native-lipsync";
import { estimateImageCost, estimateVideoCost } from "@/lib/models/pricing";
import { createFishVoice, createFishVoiceFromDesign, designFishVoice, fetchFishBalance, fishAudioChannel, fishPronunciationItems, isFishAudioModelName, isFishVoiceId, isImitationVoice, searchFishVoices, transcribeWithFish, useFishVoiceStore } from "@/lib/providers/fish-audio";
import { TIMELINE_PATH } from "@/lib/timeline-inbox";
import { requestImageQuestion, type AiTextMessage } from "@/services/api/image";
import { uploadMediaFile } from "@/services/file-storage";
import { modelOptionName, resolveModelForCapability, selectableModelsByCapability, useConfigStore } from "@/stores/use-config-store";
import { currentDirectorProject, EDITOR_TRANSITIONS, useDirectorStore, type BibleCharacter, type BibleLocation, type CharacterVoice, type DialogueLine, type DirectorCanvasApi, type DirectorTimelineApi, type MusicCue, type ShotAudio, type ShotSpec, type ShotTransition } from "@/stores/use-director-store";
import { CanvasNodeType, type CanvasNodeData, type CanvasNodeMetadata, type ReferenceRole } from "@/types/canvas";

/** Tool definition in OpenAI format (function calling). */
export type DirectorToolDef = { name: string; description: string; parameters: Record<string, unknown> };

const str = (description: string) => ({ type: "string", description });
const num = (description: string) => ({ type: "number", description });
const strArray = (description: string) => ({ type: "array", items: { type: "string" }, description });
/** Episode shot codes (E01_S01_P01): they are also used as the node title to find it on the canvas */
const EPISODE_SHOT_CODE = /^E\d{1,3}_S\d{1,3}_P\d{1,3}$/;

export const DIRECTOR_TOOLS: DirectorToolDef[] = [
    {
        name: "canvas_get_state",
        description:
            "Returns the state of the open canvas: project id and title, nodes (id, type, title, prompt, status, error if it failed, size, model, whether it has generated content), connections and availableModels (available image and video models and the ones used by default). Use it before creating or modifying nodes.",
        parameters: { type: "object", properties: {}, required: [] },
    },
    {
        name: "canvas_wait",
        description:
            "Waits (without spending turns) for in-progress generations to finish: returns when none of the listed nodes (or, without nodeIds, no node on the canvas) is still generating, or when timeoutSeconds is reached (default 480, max. 900). Returns per node: status, whether it has content, error and actual duration. USE IT instead of repeating canvas_get_state to “check whether they have finished”.",
        parameters: {
            type: "object",
            properties: {
                nodeIds: { type: "array", items: { type: "string" }, description: "Ids of the nodes to wait for (optional)" },
                timeoutSeconds: num("Maximum seconds to wait (default 480)"),
            },
            required: [],
        },
    },
    {
        name: "canvas_add_text_node",
        description: "Creates a text node on the canvas (notes, synopsis, script, shot breakdown). Returns the node id.",
        parameters: {
            type: "object",
            properties: {
                title: str("Short node title"),
                content: str("Node text"),
                x: num("Optional X position"),
                y: num("Optional Y position"),
            },
            required: ["content"],
        },
    },
    {
        name: "canvas_add_image_node",
        description: "Creates an image node with a cinematic prompt (in English). Optionally connects reference nodes and starts generation. Returns the node id.",
        parameters: {
            type: "object",
            properties: {
                title: str("Shot title, e.g. 'Shot 3 · Close-up'"),
                prompt: str("Image prompt in English"),
                referenceRole: str(
                    "Role of this image when connected as a reference: 'character' (portrait/view of a character from the bible), 'location' (location plate), 'style' (look reference), 'first_frame' (initial keyframe of a shot) or 'last_frame'",
                ),
                referenceSubject: str("Id of the bible entity it represents (character or location id) when referenceRole is character/location"),
                size: str("Format: '1280x720' (landscape), '720x1280' (portrait), '1024x1024' (square), '4:3' (classic television), '21:9' (cinemascope) or 'auto'"),
                model: str("Image model (name as it appears in availableModels.image of canvas_get_state, e.g. 'gpt-image-2'); if omitted, the default model is used"),
                referenceNodeIds: strArray("Ids of nodes (image/text) connected as references"),
                generate: { type: "boolean", description: "true to start the generation immediately" },
                x: num("Optional X position"),
                y: num("Optional Y position"),
            },
            required: ["prompt"],
        },
    },
    {
        name: "canvas_add_video_node",
        description: "Creates a video node with a cinematic prompt (in English). Can connect an image as first frame/reference and start generation. Returns the node id.",
        parameters: {
            type: "object",
            properties: {
                title: str("Shot title"),
                prompt: str("Video prompt in English: action, camera, light, duration"),
                size: str("Formato: '1280x720', '720x1280', '1024x1024', '4:3', '21:9' o 'auto'"),
                seconds: num("Duration in seconds according to the model spec (e.g. kling-v4 3–30, seedance-2.5 4–30, kling-v3 3–15, veo3.1 8)"),
                model: str("Video model (name as it appears in availableModels.video of canvas_get_state, e.g. 'grok-imagine-video'); if omitted, the default model is used"),
                referenceNodeIds: strArray("Ids of image nodes connected as references (first frame) or audio nodes (audio_url in models that support it)"),
                shots: {
                    type: "array",
                    description:
                        "kling-v3 ONLY: multi_shot sequence (2–6 takes, ≤15 s total, ≤512 characters per take) generated in a SINGLE request: same native voice and continuity between takes. Each take: prompt (English) and seconds.",
                    items: {
                        type: "object",
                        properties: { prompt: str("Take prompt"), seconds: num("Take duration") },
                        required: ["prompt", "seconds"],
                    },
                },
                generateAudio: {
                    type: "boolean",
                    description:
                        "Native audio of the model (kling-v3 `audio`, seedance `generate_audio`, wan2.6 `audio`). true only if the plan uses native voice or native ambience; false for shots with TTS dialogue.",
                },
                generate: { type: "boolean", description: "true to start the generation immediately" },
                x: num("Optional X position"),
                y: num("Optional Y position"),
            },
            required: ["prompt"],
        },
    },
    {
        name: "canvas_update_node",
        description: "Modifies an existing node: title, prompt/content, format, duration or model.",
        parameters: {
            type: "object",
            properties: {
                nodeId: str("Node id"),
                title: str("New title"),
                prompt: str("New prompt (image/video), text to say (audio) or content (text)"),
                size: str("New format"),
                seconds: num("New duration (video)"),
                model: str("New model (name from availableModels)"),
                referenceRole: str("Role as reference: character | location | style | first_frame | last_frame (images)"),
                referenceSubject: str("Id of the bible character/location the image belongs to"),
                instructions: str("AUDIO: delivery instructions (tone, pacing, emotion) that are ADDED to the bible voice; use it to fix an unnatural voice"),
                speed: num("AUDIO: velocidad 0.25–4"),
                characterId: str("AUDIO: bible character who says this line; applies their current voice (use it after changing voices in the bible and then canvas_generate)"),
                generateAudio: { type: "boolean", description: "VIDEO: native audio of the model" },
            },
            required: ["nodeId"],
        },
    },
    {
        name: "canvas_connect_nodes",
        description: "Connects two nodes: the source becomes a reference for the target (e.g. image → video).",
        parameters: {
            type: "object",
            properties: { fromNodeId: str("Source node id"), toNodeId: str("Target node id") },
            required: ["fromNodeId", "toNodeId"],
        },
    },
    {
        name: "canvas_generate",
        description: "Starts generation for one or more image or video nodes already created (consumes credits). Generation is asynchronous: check the status later with canvas_get_state.",
        parameters: { type: "object", properties: { nodeIds: strArray("Ids of the nodes to generate") }, required: ["nodeIds"] },
    },
    {
        name: "canvas_delete_nodes",
        description: "Deletes nodes from the canvas.",
        parameters: { type: "object", properties: { nodeIds: strArray("Ids of the nodes to delete") }, required: ["nodeIds"] },
    },
    {
        name: "canvas_arrange",
        description:
            "ARRANGES / organizes the canvas. mode 'auto' = automatic layout by connections (like Ctrl+Shift+L), 'storyboard' = top row with the bible and a row of shots in plan order, 'grid' = places the given nodeIds in a grid (in the given order) or 'row' = in a single row. Use it when the user asks to arrange, organize, align, clean up or put in a row/grid; then focus the result.",
        parameters: {
            type: "object",
            properties: {
                mode: str("auto | storyboard | grid | row"),
                nodeIds: strArray("Nodes to arrange (grid/row; if omitted in grid, all nodes with content). With selectedNodeIds from the snapshot you can arrange “these”."),
                columns: num("Grid columns (default 4)"),
            },
            required: ["mode"],
        },
    },
    {
        name: "image_upscale",
        description:
            "SCALE / enlarges an image on the canvas (scale up, upscale, more resolution). mode 'local' = rescaling on the local machine (identical, no new detail, up to 4096 px on the longest side; free and immediate); mode 'ai' = regenerates the image at the model's maximum resolution (4K) using the original as a reference: adds detail and sharpness but may alter small features (check identity). Creates a new node connected to the original and returns its id.",
        parameters: {
            type: "object",
            properties: {
                nodeId: str("Image node to scale"),
                mode: str("local | ai (default local)"),
                targetLongEdge: num("local: desired longest side in px (default 4096)"),
                model: str("ai: image model with references and 4K (default the best available according to models_list)"),
                generate: { type: "boolean", description: "ai: start generation now (default true)" },
            },
            required: ["nodeId"],
        },
    },
    {
        name: "models_list",
        description:
            "Capabilities sheet of the available models (the provider docs): which references they support (images/video/audio and roles), resolutions (4K = scale/upscale), durations, generated audio, lip sync, what each one is for and notes. Call it before choosing a model for a special task (editing an image with references, scaling to 4K, video from video, motion control, extending a video, lip sync…).",
        parameters: {
            type: "object",
            properties: {
                kind: str("image | video (default image)"),
                query: str("Optional filter by name, use or capability (e.g. '4k', 'edit', 'extend', 'lip')"),
            },
            required: [],
        },
    },
    {
        name: "project_set_plan",
        description:
            "Sets the project title and the assembly order of the shots. Required after creating the video nodes: from then on SIAMANG watches the generations and, when all of them finish, sends the shots to the Timeline in this order, creates the project and opens it automatically.",
        parameters: {
            type: "object",
            properties: {
                title: str("Project title (used as the canvas name and the Timeline project name)"),
                shotNodeIds: strArray("Ids of the video (or image) nodes in assembly order"),
                notes: str("Notas opcionales de montaje"),
            },
            required: ["title", "shotNodeIds"],
        },
    },
    {
        name: "project_set_bible",
        description:
            "Saves or updates the project's VISUAL BIBLE (source of truth for continuity): characters with permanent traits and their portrait nodes, locations with their description and light, and the shared style. Automatically marks the listed image nodes with their reference role (character/location) and their entity. Call it before creating shots and every time you approve a new portrait. Returns the bible with versions.",
        parameters: {
            type: "object",
            properties: {
                characters: {
                    type: "array",
                    description: "Characters (one per identity). If the id already exists, it is updated and its version is bumped.",
                    items: {
                        type: "object",
                        properties: {
                            id: str("Stable lowercase id without spaces, e.g. 'lucia'"),
                            name: str("Nombre"),
                            identity: str(
                                "PERMANENT traits in English (30–40 words): apparent age, skin, hair, face, distinctive features, build. It will be repeated verbatim in every prompt.",
                            ),
                            wardrobe: str("Default wardrobe and accessories (English)"),
                            variants: str("Variantes autorizadas y estados temporales permitidos (opcional)"),
                            masterNodeId: str("Id of the image node with the canonical portrait"),
                            refNodeIds: strArray("Ids of nodes with derived views (turn, profile, full body…)"),
                            voice: {
                                type: "object",
                                description:
                                    "Persistent VOICE identity (required if the character speaks): TTS model and provider voice (availableModels.audio.voices), language, accent, base register and pronunciations. The emotion of each line is set on the shot (delivery), not here.",
                                properties: {
                                    model: str("Modelo TTS, p. ej. 'gpt-4o-mini-tts'"),
                                    voiceId: str(
                                        "Provider voice: alloy | echo | fable | onyx | nova | shimmer (OpenAI TTS) or the 32-character id of a Fish Audio voice (audio_search_voices) with model s2.1-pro / s2.1-pro-free / s2-pro / s1",
                                    ),
                                    language: str("Character language (e.g. 'es-ES')"),
                                    accent: str("Acento (opcional)"),
                                    instructions: str("Base register/timbre/style in English, e.g. 'Warm, low, unhurried; slight rasp'"),
                                    speed: num("Velocidad base 0.25–4 (1 = normal)"),
                                    pronunciation: {
                                        type: "object",
                                        description: 'Name/term pronunciation: {"Zephyra": "ZEF-ih-ra"}',
                                        additionalProperties: { type: "string" },
                                    },
                                },
                                required: ["model", "voiceId"],
                            },
                        },
                        required: ["id", "name", "identity"],
                    },
                },
                locations: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            id: str("Id estable, p. ej. 'faro'"),
                            name: str("Nombre"),
                            description: str("Spatial layout, architecture, recognizable elements (English)"),
                            lighting: str("Light/mood/time-of-day block (English), repeated verbatim"),
                            refNodeIds: strArray("Ids of image nodes with location plates"),
                            ambience: str("Location sound ambience (English): wind, sea, distant traffic, studio silence…"),
                        },
                        required: ["id", "name", "description"],
                    },
                },
                style: {
                    type: "object",
                    properties: {
                        look: str("Shared style paragraph (English): optics, texture, contrast, palette"),
                        camera: str("Shared camera language"),
                        negative: str("Shared negative list"),
                        pace: str("Tono narrativo y ritmo de montaje"),
                        sound: {
                            type: "object",
                            description: "Project sound criteria",
                            properties: {
                                music: str("Role and style of the music (or 'none')"),
                                ambience: str("Tratamiento de ambientes"),
                                sfx: str("Criterio de efectos"),
                                voices: str("Tratamiento de voces (registro, proximidad)"),
                                mix: str("Mix hierarchy (voice > effects > music…)"),
                            },
                        },
                    },
                },
                deliveryProfile: str("\"Delivery profile: web-16-9 (default) | social-9-16 | cinema-2-39\""),
            },
            required: [],
        },
    },
    {
        name: "project_set_shots",
        description:
            "Sets the project's SHOT PLAN (replaces project_set_plan): title, and for each shot its video node, scene, duration, shot type, camera, action, characters (bible ids), location (id), continuity with neighboring shots, chosen model and reason. Sets the edit order, renames the canvas, sorts the storyboard and moves the project to 'generating': from here on SIAMANG watches the generations, checks each shot's continuity against the bible and assembles the Timeline.",
        parameters: {
            type: "object",
            properties: {
                title: str("Project title"),
                append: {
                    type: "boolean",
                    description:
                        "true = adds/replaces these shots while keeping the ones already set (to send the plan in batches of 3–4 shots without exhausting the response). false/omitted = replaces the whole plan.",
                },
                shots: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            id: str("Shot id, e.g. 'S1-02'"),
                            nodeId: str("Id of the shot's video node"),
                            scene: str("Escena, p. ej. 'A · Portal'"),
                            intent: str("Narrative intent of the shot"),
                            seconds: num("Expected duration (must fit the speech: ~2.3 words/s + pauses)"),
                            size: str("Tipo de plano (PG/PM/PP/detalle)"),
                            camera: str("Camera angle and movement"),
                            action: str("Action with start and end state; position and orientation of each character"),
                            characters: strArray("Ids of bible characters present"),
                            location: str("Location id"),
                            continuity: str("Continuity with adjacent shots: movement direction, eyelines, axis, light"),
                            keyframeNodeId: str("Image node with the shot's keyframe (if any)"),
                            model: str("Modelo elegido"),
                            why: str("Reason for the model choice"),
                            transition: {
                                type: "object",
                                description:
                                    "IN transition into this shot in the edit (optional; otherwise the style decides it). type: cut | dissolve | fadeBlack | slideLeft | slideRight | slideUp | slideDown | pushLeft | pushRight | zoomIn | zoomOut | wipeLeft | wipeRight | wipeRadial | iris | inkBleed | lightLeak | filmBurn | glitch | flash | defocus",
                                properties: { type: str("Tipo"), seconds: num("Duration (0.3–1.5 s)") },
                                required: ["type"],
                            },
                            dialogue: {
                                type: "array",
                                description: "Spoken lines in order (empty = no dialogue). Each one creates an audio node with the character's bible voice.",
                                items: {
                                    type: "object",
                                    properties: {
                                        id: str("Line id, e.g. 'S1-02-a'"),
                                        characterId: str("Id of the speaking character (or 'narrator')"),
                                        text: str("EXACT text to be spoken"),
                                        delivery: str("Emotion/intensity/pace of this line (does not change the voice)"),
                                        at: num("Seconds from the start of the shot when it begins"),
                                        lipSync: { type: "boolean", description: "true if the character speaks on camera and lip sync is needed" },
                                        audioNodeId: str("Already generated audio node (if any)"),
                                    },
                                    required: ["id", "characterId", "text"],
                                },
                            },
                            audio: {
                                type: "object",
                                description: "Sound decision for the shot (without it: silent except for sequence music). Silence is a decision too.",
                                properties: {
                                    native: str("Native audio from the video model: 'none' (muted), 'ambience' (only if there is no dialogue), 'full' (model voice: NOT stable across shots)"),
                                    voiceMode: str(
                                        "Voice flow for the shot: 'native' (voice generated by the video model: kling-v3 audio / seedance-2 generate_audio; only if the character doesn't speak in other shots or the whole sequence runs in one kling-v3 multi_shot), 'externalLipSync' (bible TTS sent as audio_url to wan2.5/2.6/3.0 or seedance-2 without keyframe), 'external' (bible TTS on a separate track)",
                                    ),
                                    ambience: str("Requested ambience if it differs from the location"),
                                    ambienceNodeId: str("Audio node with the separately generated ambience"),
                                    sfx: {
                                        type: "array",
                                        items: {
                                            type: "object",
                                            properties: {
                                                id: str("Id"),
                                                description: str("Effect (English)"),
                                                at: num("Second of the shot"),
                                                audioNodeId: str("Audio node"),
                                            },
                                            required: ["id", "description", "at"],
                                        },
                                    },
                                    musicCue: str("Id of the sequence's music cue (or 'none')"),
                                    silence: { type: "boolean", description: "Silencio deliberado" },
                                },
                            },
                        },
                        required: ["id", "nodeId"],
                    },
                },
                musicCues: {
                    type: "array",
                    description: "Music per SEQUENCE or arc (not per clip): each cue covers several shots with fades and ducking under dialogue.",
                    items: {
                        type: "object",
                        properties: {
                            id: str("Cue id, e.g. 'M1'"),
                            shotIds: strArray("Ids of the shots it covers, in order"),
                            prompt: str("Style/function description (English)"),
                            instrumental: { type: "boolean", description: "true = no sung vocals (recommended under dialogue)" },
                            seconds: num("Target duration (sum of shots + tail)"),
                            audioNodeId: str("Already generated audio node"),
                            duckDb: num("Ducking under dialogue in dB (default -9)"),
                            volumeDb: num("Base volume in dB (default -12)"),
                            fadeInSeconds: num("Fundido de entrada"),
                            fadeOutSeconds: num("Fundido de salida"),
                        },
                        required: ["id", "shotIds", "prompt"],
                    },
                },
                targetSeconds: num(
                    "EXACT duration of the final edit in seconds (e.g. 120). Auto-assembly adjusts the trims so the Timeline lasts exactly that long. Pass it in the first call.",
                ),
                continuityCheck: { type: "boolean", description: "false to assemble without checking continuity (default true)" },
                editStyle: {
                    type: "string",
                    enum: ["cut", "smooth", "cinematic"],
                    description:
                        "Auto-assembly style: cut (cuts only), smooth (dissolves and J-cuts, default) or cinematic (fades to black between scenes, Ken Burns). With this you do NOT need to call project_assemble.",
                },
            },
            required: ["title", "shots"],
        },
    },
    {
        name: "canvas_add_audio_node",
        description:
            "Creates an AUDIO node and (optionally) generates it: kind 'dialogue' (text to speech with the character's BIBLE VOICE: don't pick a voice by hand if the character has a voice), 'music' (Suno/FlowMusic: one piece per sequence, instrumental if it plays under dialogue), 'ambience' or 'sfx' (only if availableModels.audio has a model that generates it). Returns the node id and the estimated speech duration.",
        parameters: {
            type: "object",
            properties: {
                title: str("Title, e.g. 'Voice · S1-02 · Lucía'"),
                kind: str("dialogue | music | ambience | sfx"),
                text: str("Exact text to speak (dialogue) or description (music/ambience/sfx, in English)"),
                characterId: str("Id of the bible character speaking (dialogue)"),
                delivery: str("Emotion/intensity/pace of this line"),
                model: str("Audio model (availableModels.audio); for dialogue it is taken from the bible voice if one exists"),
                voice: str("Provider voice (only if the character has no bible voice or is the narrator): OpenAI name or Fish Audio voice id"),
                instructions: str("Additional performance instructions"),
                seconds: num("Target duration (music/ambience)"),
                instrumental: { type: "boolean", description: "No sung vocals (music)" },
                shotId: str("Id of the shot it belongs to"),
                lineId: str("Id of the plan line it corresponds to (dialogue)"),
                turns: {
                    type: "array",
                    description:
                        "Fish Audio S2/drama ONLY: multi-character dialogue in ONE single audio (natural turns). Each turn uses its character's bible voice. Use it when two characters talk in the same shot and you don't need one track per line.",
                    items: {
                        type: "object",
                        properties: {
                            characterId: str("Bible character"),
                            lineId: str("Plan line"),
                            text: str("Texto exacto"),
                            delivery: str("Brief emotion for this turn"),
                        },
                        required: ["characterId", "text"],
                    },
                },
                generate: { type: "boolean", description: "true to generate now" },
            },
            required: ["kind"],
        },
    },
    {
        name: "audio_transcribe",
        description:
            "Transcribes an audio node with Fish Audio ASR (deterministic): heard text, real duration and start/end of each segment in seconds. Useful to check that a voice says the whole text, to set the lines' `at`, and for subtitles. Requires the Fish Audio provider.",
        parameters: {
            type: "object",
            properties: {
                nodeId: str("Id of the audio node"),
                language: str("Pista de idioma (es, en…)"),
                pro: { type: "boolean", description: "transcribe-1-pro: marca hablantes <|speaker:n|> y emociones [happy]" },
            },
            required: ["nodeId"],
        },
    },
    {
        name: "audio_clone_voice",
        description:
            "Creates a CUSTOM VOICE in Fish Audio from 1–20 canvas audio nodes (clean 10–30 s samples of ONE single person; the user must have that person's permission). Returns the voice id (32 characters) to use as voiceId in project_set_bible. It is instant and private. Requires the Fish Audio provider.",
        parameters: {
            type: "object",
            properties: {
                title: str("Voice name"),
                audioNodeIds: { type: "array", items: { type: "string" }, description: "Audio nodes with the samples" },
                texts: {
                    type: "array",
                    items: { type: "string" },
                    description: "Transcription of each sample (optional; if missing, Fish transcribes it)",
                },
            },
            required: ["title", "audioNodeIds"],
        },
    },
    {
        name: "audio_design_voice",
        description:
            "Designs a NEW voice from an English description (Fish Audio voice-design-1, $0.01 per request): returns 1–4 candidates and creates one preview audio node per candidate (“Designed voice · n”). Then audio_save_designed_voice turns the chosen candidate into a reusable voice. Use it when the library lacks the voice the bible asks for (age, timbre, accent, register).",
        parameters: {
            type: "object",
            properties: {
                instruction: str("Voice description in English (timbre, age, gender, accent, register), ≤2000 characters"),
                language: str("BCP-47 language of the sample (es, en…)"),
                referenceText: str("Frase de prueba (≤150 caracteres)"),
                n: num("Candidates 1–4 (default 2)"),
            },
            required: ["instruction"],
        },
    },
    {
        name: "audio_save_designed_voice",
        description:
            "Saves a candidate from audio_design_voice as a reusable Fish Audio voice (POST /model with voice_design_signatures). Returns the voiceId for the bible. Uploads the candidate's audio with its signature.",
        parameters: {
            type: "object",
            properties: {
                signature: str("id of the candidate returned by audio_design_voice"),
                nodeId: str("nodeId of the candidate (the “Designed voice · n” node)"),
                title: str("Voice name"),
            },
            required: ["signature", "title"],
        },
    },
    {
        name: "audio_search_voices",
        description:
            "Searches the FISH AUDIO library (only if availableModels.audio.voiceLibraryModels is not empty): by language (es, en, fr, de, it, pt, ru, zh, ja…), title text and tags (male/female, young/old, narration, warm, calm, energetic, deep…). Returns id (32 characters) — that id is the bible voiceId — with title, languages, tags and sample. own:true lists your own cloned voices. Pick the voice by the character's native language, gender and apparent age, and register.",
        parameters: {
            type: "object",
            properties: {
                language: str("Language code (es, en, fr…)"),
                query: str("Title text (optional)"),
                tag: str("Etiqueta (male, female, young, old, narration, calm, energetic…)"),
                own: { type: "boolean", description: "Only your own (cloned) voices" },
                limit: num("Maximum results (≤30)"),
            },
            required: [],
        },
    },
    {
        name: "qc_review_voice",
        description:
            "LISTENS to a generated voice (a dialogue audio node) with an audio model and scores naturalness, prosody, pronunciation, pacing, emotional fit and artifacts (robotic, exaggerated breaths/filler); transcribes and checks that the text is complete. Pass: naturalness ≥7, artifacts ≤3, text ≥8/10. If the channel has no model with audio input it returns pending:true (validation stays PENDING, not passed). Use it after generating each line; if it fails, adjust delivery/instructions/speed (canvas_update_node) and regenerate (max 2 attempts) before changing voice with the user's permission.",
        parameters: { type: "object", properties: { nodeId: str("Id of the audio node") }, required: ["nodeId"] },
    },
    {
        name: "plan_pick_model",
        description:
            "Ranks the available video models according to a shot's REQUIREMENTS (characters and views per character, keyframe, last frame, input dialogue audio, native audio, duration, format). Excludes those that fail an essential requirement and explains why. Use it before creating each video node.",
        parameters: {
            type: "object",
            properties: {
                characters: num("Nº de personajes presentes"),
                viewsPerCharacter: num("Available views per character (1 = portrait only)"),
                keyframe: { type: "boolean" },
                lastFrame: { type: "boolean" },
                dialogueAudio: {
                    type: "boolean",
                    description: "TTS audio will be sent to the model (lip sync): only wan2.6-i2v-flash / wan2.5 / seedance-2.x / wan3.0 document it",
                },
                voiceMode: str("native | externalLipSync | external (shot voice flow)"),
                sequenceShots: num("Number of takes if the whole sequence would go in one kling-v3 multi_shot (≤6, ≤15 s)"),
                speakerAcrossShots: {
                    type: "boolean",
                    description: "The same character speaks in more shots (the native voice would change between generations)",
                },
                nativeAudio: str("none | ambience | full"),
                seconds: num("Duration"),
                aspect: str("16:9 | 9:16 | 1:1 | 4:3 | 21:9"),
            },
            required: ["characters", "viewsPerCharacter", "keyframe"],
        },
    },
    {
        name: "project_audio_check",
        description:
            "DETERMINISTIC check of the plan's sound: dialogue that doesn't fit its shot, lines with no audio, a voice different from the bible, out-of-sync voice, audio longer than the shot, cues with no music or too short, lip sync requested from a model with no audio input. Returns issues (block/warn) and the assembly plan (tracks, starts, fades, ducking under dialogue).",
        parameters: { type: "object", properties: {}, required: [] },
    },
    {
        name: "project_impact",
        description: "Before changing a voice, an identity, a setting or a shot's duration: which shots, lines and cues would be affected (dependencies), so you only regenerate those.",
        parameters: {
            type: "object",
            properties: {
                characterId: str("Personaje"),
                voice: { type: "boolean", description: "Change the voice" },
                identity: { type: "boolean", description: "Change the visual identity/portrait" },
                locationId: str("Escenario"),
                shotId: str("Shot whose duration changes"),
                seconds: { type: "boolean" },
            },
            required: [],
        },
    },
    {
        name: "canvas_set_reference_role",
        description:
            "Assign an image node's reference role (character | location | style | first_frame | last_frame) and the bible entity it belongs to. The video scripts translate the role into each model's real fields (element_list, image_with_roles, generation_type…).",
        parameters: {
            type: "object",
            properties: {
                nodeId: str("Image node id"),
                role: str("character | location | style | first_frame | last_frame"),
                subject: str("Id de personaje/escenario (opcional)"),
            },
            required: ["nodeId", "role"],
        },
    },
    {
        name: "qc_review_shot",
        description:
            "Checks an already generated shot's continuity against the bible (vision model): identity per character (0–10), number of characters, wardrobe, setting, style and framing. Pass threshold 7/10. It is a probabilistic evaluation: use it to decide whether to regenerate a shot keeping its references.",
        parameters: { type: "object", properties: { nodeId: str("Video (or image) node id") }, required: ["nodeId"] },
    },
    {
        name: "project_assemble",
        description:
            "Assembles (or RE-ASSEMBLES) the Timeline with the plan's shots right now, even if the continuity check has flagged shots. style = assembly style: 'cut' (cuts only, no blacks), 'smooth' (head/tail trims, dissolves on ellipses and scene changes, J-cuts with dialogue, short blacks; default), 'cinematic' (also fades to black between scenes, Ken Burns on static shots, long blacks and a musical tail). Use it when the user asks for “assemble”, “re-assemble”, “faster/terser” (cut) or “smoother/more cinematic”.",
        parameters: {
            type: "object",
            properties: { style: str("cut | smooth | cinematic (optional; otherwise the project's current style)") },
            required: [],
        },
    },
    {
        name: "timeline_list_projects",
        description:
            "Lists the Timeline assemblies (simple editor) and which one is active.",
        parameters: { type: "object", properties: {}, required: [] },
    },
    {
        name: "timeline_create_project",
        description:
            "Creates a new assembly in the Timeline (simple editor), makes it active and returns its id. Then timeline_send_nodes with that projectId places the shots directly in it.",
        parameters: { type: "object", properties: { name: str("Project name") }, required: ["name"] },
    },
    {
        name: "timeline_open_project",
        description:
            "Marks a Timeline assembly as active by id (to show it to the user, call timeline_open afterwards).",
        parameters: { type: "object", properties: { projectId: str("Project id") }, required: ["projectId"] },
    },
    {
        name: "timeline_send_nodes",
        description:
            "Adds already generated video/image/audio nodes from the canvas to the given assembly (or the active one, or a new one), in the given order: videos and images go together in the shot strip and audios go to the Music track. Returns the projectId and how many were added.",
        parameters: { type: "object", properties: { nodeIds: strArray("Node ids, in assembly order"), projectId: str("Target assembly (optional: the active one by default)") }, required: ["nodeIds"] },
    },
    {
        name: "timeline_get_state",
        description:
            "Reads the REAL Timeline assembly (simple editor): a shot strip (V1) in order and audio tracks named Dialogue/Ambience/Effects/Music. Per shot: id, name (shot code), start/end in seconds, trim (in), leftover material (tailHandle, useful for fades), volume dB, its own sound, incoming transition (cut | dissolve | fadeBlack | fadeWhite) and smooth zoom. Also format, fit and ending. Use it BEFORE editing and to check the result.",
        parameters: {
            type: "object",
            properties: {
                projectId: str("Timeline project (by default the one of this project's assembly)"),
                detail: { type: "boolean", description: "true: includes per clip all its effects with their parameters (current value and number of keyframes): motion (position [x,y] in frame pixels, scale %, rotation °, anchor), opacity (opacity %, blend), time_remap (speed %), applied effects (gaussian_blur, lumetri…) and text/shape layers (graphic_text…)" },
            },
            required: [],
        },
    },
    {
        name: "timeline_review_frames",
        description:
            "LOOK at the result: renders frames of the assembly (with fades, zoom and fit, same as the export) at the given seconds (up to 6) and a vision model reviews them with your question (framing, black bars, continuity between shots, color jumps…). Returns the review as text and the size of each frame.",
        parameters: {
            type: "object",
            properties: {
                projectId: str("Timeline project (optional)"),
                seconds: { type: "array", items: { type: "number" }, description: "Seconds of the sequence to review (1–6), e.g. start, middle and end of an animation" },
                question: str("What the reviewer must check (e.g. “does the title read fully, centered and inside the safe area?”)"),
            },
            required: ["seconds"],
        },
    },
    {
        name: "timeline_delete_projects",
        description:
            "Deletes Timeline assemblies (and their media that no other assembly uses). Only when the user explicitly asks. Cannot be undone.",
        parameters: { type: "object", properties: { projectIds: strArray("Ids of the projects to delete") }, required: ["projectIds"] },
    },
    {
        name: "timeline_edit",
        description:
            "Edits the assembly with operations in order (the user can undo in the editor). Operations: {op:'transition', id, type, seconds} incoming transition of shot id (type: cut | dissolve | fadeBlack | fadeWhite; dissolve crossfades with the previous shot and shortens the assembly by its duration); {op:'trim', id, in, duration} trim (seconds inside the media and visible duration; the following shots shift); {op:'move', id, index} changes the shot's position in the strip (0 = first) · {op:'move', id, start} moves an unanchored audio; {op:'split', id, at} (absolute second); {op:'delete', ids:[…]} (also deletes the audios anchored to the shot); {op:'duplicate', id}; {op:'volume', id, db, muted, fadeIn, fadeOut, duck, duckDb, toEnd} (on a video shot, db/muted are its own sound; duck=true lowers the music under the dialogue; toEnd=true extends the music to the end); {op:'kenburns', id, on}; {op:'aspect', ratio:'16:9'|'9:16'|'1:1'|'4:3'|'4:5'|'21:9'}; {op:'fit', fit:'contain'|'cover'}; {op:'ending', type:'cut'|'fadeBlack'|'fadeWhite', seconds}; {op:'seek', at}. There are no effects, texts, masks or keyframes. Returns the result of each operation, the final assembly and the verification (duration, overlapping voices, missing shots).",
        parameters: {
            type: "object",
            properties: {
                projectId: str("Timeline project (by default the one of this project's assembly)"),
                ops: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            op: str("transition | trim | move | split | delete | duplicate | volume | kenburns | aspect | fit | ending | seek"),
                            id: str("Clip id"),
                            ids: strArray("Ids (delete)"),
                            type: str("Transition type"),
                            seconds: num("Transition duration"),
                            in: num("Start within the clip (s)"),
                            duration: num("Visible duration (s)"),
                            start: num("New start (s)"),
                            at: num("Segundo absoluto (split/seek)"),
                            db: num("Volumen dB"),
                            muted: { type: "boolean" },
                            fadeIn: num("Fundido de entrada (s)"),
                            fadeOut: num("Fundido de salida (s)"),
                            ratio: str("Formato (aspect)"),
                            index: num("New shot position (move, 0 = first)"),
                            duck: { type: "boolean", description: "Duck under dialogue (volume)" },
                            duckDb: num("How many dB it drops (volume, e.g. -12)"),
                            toEnd: { type: "boolean", description: "Music to the end (volume)" },
                            on: { type: "boolean", description: "Activar (kenburns)" },
                            fit: str("contain | cover (fit)"),
                        },
                        required: ["op"],
                    },
                },
            },
            required: ["ops"],
        },
    },
    {
        name: "timeline_open",
        description:
            "Opens the Timeline (simple editor) in the active assembly or the given one.",
        parameters: { type: "object", properties: { projectId: str("Montaje a abrir (opcional)") }, required: [] },
    },
];

type ToolArgs = Record<string, unknown>;

const REFERENCE_ROLES = ["character", "location", "style", "first_frame", "last_frame"];
/** Start of the “no canvas” error: runDirectorTool recognizes it to open the project canvas and retry. */
const NO_CANVAS = "No canvas is open.";

function requireCanvas() {
    const api = useDirectorStore.getState().canvasApi;
    if (!api) throw new Error(`${NO_CANVAS} Ask the user to open a canvas (My canvases) and try again.`);
    return api;
}


/** Compact model card for the Director (one line). */
function modelCard(name: string, kind: "image" | "video"): string {
    const caps = findModelCapabilities(name, kind);
    if (!caps) return `${name}`;
    const parts: string[] = [];
    parts.push(i18n.t(`models.bestFor.${caps.bestFor}`, { defaultValue: caps.bestFor }).split(/[.:;]/)[0].slice(0, 70));
    if (caps.image) parts.push(`refs≤${caps.image.max ?? "?"}${caps.image.roles?.length ? " (" + caps.image.roles.join("/") + ")" : ""}`);
    else parts.push("no image references");
    if (kind === "video") {
        if (caps.video) parts.push(`input video${caps.video.maxSeconds ? " ≤" + caps.video.maxSeconds + " s" : ""}`);
        if (caps.audio) parts.push(`audio de entrada${caps.audio.maxSeconds ? " ≤" + caps.audio.maxSeconds + " s" : ""}`);
        if (caps.lipSync === "documented") parts.push("LIP SYNC documentado");
        else if (caps.lipSync === "partial") parts.push("lip sync parcial");
        if (caps.durations?.length) parts.push(`${caps.durations.join("/")} s`);
        else if (caps.durationRange) parts.push(`${caps.durationRange.min}–${caps.durationRange.max} s`);
        if (caps.audioOut === "yes") parts.push("audio generado siempre");
        else if (caps.audioOut === "optional") parts.push("audio generado opcional");
    }
    if (caps.resolutions?.length) parts.push(caps.resolutions.join("/"));
    // Indicative price (public pricing table of the media gateway): per second for video (720p), per image for image (1K)
    const cost = kind === "video" ? estimateVideoCost({ model: name, seconds: 1, vquality: "720" }) : estimateImageCost({ model: name, tier: "1k" });
    if (cost) parts.push(kind === "video" ? `${cost.credits.toFixed(2)} cr/s (${cost.spec})` : `${cost.credits.toFixed(2)} cr/img (${cost.spec})`);
    if (caps.notes?.length) parts.push("notas: " + caps.notes.join(","));
    return `${name} · ${parts.join(" · ")}`;
}

/** Highest documented resolution of an image model ("4K", "4k", "4MP"…) and whether it reaches 4K. */
function maxImageResolution(caps: ModelCapabilities | null): { value?: string; is4k: boolean } {
    const list = caps?.resolutions || [];
    const four = list.find((r) => /^4\s*k$/i.test(r)) || list.find((r) => /4mp|4096/i.test(r));
    if (four) return { value: four, is4k: true };
    const two = list.find((r) => /^2\s*k$/i.test(r)) || list.find((r) => /2mp|2048/i.test(r));
    return { value: two || list[list.length - 1], is4k: false };
}

function summarizeSnapshot(api: DirectorCanvasApi) {
    const snap = api.getSnapshot();
    const nodes = snap.nodes.map((node) => ({
        id: node.id,
        type: node.type,
        title: node.title,
        prompt: (node.metadata?.prompt || node.metadata?.content || "").slice(0, 140),
        status: node.metadata?.status || "idle",
        error: node.metadata?.status === "error" ? String(node.metadata?.errorDetails || "").slice(0, 240) || undefined : undefined,
        hasContent: Boolean(node.metadata?.content) && node.type !== CanvasNodeType.Text,
        size: node.metadata?.size,
        seconds: node.metadata?.seconds,
        model: node.metadata?.model,
        referenceRole: node.metadata?.referenceRole,
        referenceSubject: node.metadata?.referenceSubject,
        audioVoice: node.type === CanvasNodeType.Audio ? node.metadata?.audioVoice : undefined,
        audioKind: node.type === CanvasNodeType.Audio ? node.metadata?.audioKind : undefined,
        durationSeconds: node.metadata?.durationMs ? Math.round(node.metadata.durationMs / 100) / 10 : undefined,
        position: node.position,
    }));
    const project = currentDirectorProject();
    const bible = project?.bible
        ? {
              characters: project.bible.characters.map((c) => ({ id: c.id, name: c.name, identity: c.identity, wardrobe: c.wardrobe, variants: c.variants, masterNodeId: c.masterNodeId, refNodeIds: c.refNodeIds, version: c.version, voice: c.voice })),
              locations: project.bible.locations.map((l) => ({ id: l.id, name: l.name, description: l.description, lighting: l.lighting, ambience: l.ambience, refNodeIds: l.refNodeIds, version: l.version })),
              style: project.bible.style,
          }
        : undefined;
    const shots = project?.shots?.map((shot) => ({ ...shot, qc: project.qc?.[shot.nodeId] ? { pass: project.qc[shot.nodeId].pass, summary: describeQc(project.qc[shot.nodeId]) } : undefined, dialogue: shot.dialogue?.map((line) => ({ ...line, voiceQc: line.audioNodeId && project.voiceQc?.[line.audioNodeId] ? { pass: project.voiceQc[line.audioNodeId].pass, pending: project.voiceQc[line.audioNodeId].pending, summary: describeVoiceQc(project.voiceQc[line.audioNodeId]) } : undefined })) }));
    const config = useConfigStore.getState().config;
    const audioModels = selectableModelsByCapability(config, "audio").map(modelOptionName);
    const imageNames = selectableModelsByCapability(config, "image").map(modelOptionName);
    const videoNames = selectableModelsByCapability(config, "video").map(modelOptionName);
    const availableModels = {
        image: imageNames,
        video: videoNames,
        // Compact cards (the provider docs): to pick a model by capability (references, editing, 4K = upscale, video/audio input, lip sync, durations)
        imageCards: imageNames.map((m) => modelCard(m, "image")),
        image4k: imageNames.filter((m) => { const c = findModelCapabilities(m, "image"); return Boolean(c?.image) && maxImageResolution(c).is4k; }),
        videoCards: "use models_list {kind:'video'} for the video model specs (references, input video/audio, lip sync, durations)",
        audio: {
            tts: audioModels.filter((m) => findAudioCapabilities(m)?.category === "tts"),
            music: audioModels.filter((m) => findAudioCapabilities(m)?.category === "music"),
            voices: Array.from(new Set(audioModels.flatMap((m) => findAudioCapabilities(m)?.voices || []))),
            voiceClone: audioModels.filter((m) => findAudioCapabilities(m)?.voiceClone !== "no"),
            voiceLibraryModels: audioModels.filter((m) => findAudioCapabilities(m)?.voiceLibrary),
            // Fish Audio: documented capabilities available when a provider is configured (deterministic ASR, voice design, cloning, multi-speaker, pronunciation)
            fish: fishAudioChannel(config)
                ? { asr: "audio_transcribe (transcribe-1: text, duration, per-segment timings; 0.36 $/h)", voiceDesign: "audio_design_voice → audio_save_designed_voice (0.01 $/request)", voiceClone: "audio_clone_voice (1–20 muestras de 10–30 s)", multiSpeaker: "canvas_add_audio_node turns:[…] (only s2-pro/s2.1-pro/s2.1-pro-free/drama-3-preview)", pronunciation: "voice.pronunciation in CMU Arpabet (English), pinyin with tone (Chinese) or accented romaji (Japanese); other formats are ignored", pauses: "[break] / [long-break] in the text (S2)", pricing: "TTS 15 $/M bytes (s2.1-pro, s2-pro, s1); s2.1-pro-free 0 $", credit: null as number | null, creditDetail: null as string | null }
                : null,
            fishVoices: (() => {
                const store = useFishVoiceStore.getState();
                return store.recent.map((id) => store.voices[id]).filter(Boolean).slice(0, 12).map((v) => ({ id: v.id, title: v.title, languages: v.languages, tags: v.tags.slice(0, 6), own: v.own || false }));
            })(),
            sfxOrAmbience: [] as string[],
        },
        videoWithAudioInput: selectableModelsByCapability(config, "video").map(modelOptionName).filter((m) => AUDIO_INPUT_MODEL_RE.test(m.toLowerCase())),
        // NATIVE lip sync: the model generates the video with the connected voice and returns it inside the clip (wan2.5/2.6/2.7)
        videoWithLipSync: selectableModelsByCapability(config, "video").map(modelOptionName).filter((m) => embedsReferenceAudio(m)),
        // SkyReels: moves the mouth but returns the video MUTED (don't use for spoken shots)
        videoReturningSilentWithVoice: selectableModelsByCapability(config, "video").map(modelOptionName).filter((m) => /^skyreels-v4/i.test(m)),
        videoWithNativeVoice: selectableModelsByCapability(config, "video").map(modelOptionName).filter((m) => nativeVoiceCapable(m)),
        voiceReviewModel: (() => { const m = findVoiceReviewModel(config); return m ? modelOptionName(m) : null; })(),
        lipSyncEndpoint: null as null, // there is no separate lip-sync endpoint: it's part of video generation (videoWithLipSync)
        defaultImage: modelOptionName(resolveModelForCapability(config, undefined, "image")),
        defaultVideo: modelOptionName(resolveModelForCapability(config, undefined, "video")),
        defaultAudio: modelOptionName(resolveModelForCapability(config, undefined, "audio")),
    };
    return { projectId: snap.projectId, title: snap.title, nodeCount: nodes.length, nodes, selectedNodeIds: snap.selectedNodeIds || [], connections: snap.connections.map((c) => ({ from: c.fromNodeId, to: c.toNodeId })), availableModels, bible, shots, musicCues: project?.musicCues, deliveryProfile: project?.deliveryProfile || DEFAULT_DELIVERY_PROFILE, projectStatus: project?.status };
}

/** Converts a model's short name (e.g. 'grok-imagine-video') into the internal channel::model value. */
function resolveDirectorModel(value: unknown, capability: "image" | "video" | "audio"): string | undefined {
    if (typeof value !== "string" || !value.trim()) return undefined;
    const wanted = value.trim().toLowerCase();
    const config = useConfigStore.getState().config;
    const options = selectableModelsByCapability(config, capability);
    return options.find((o) => o.toLowerCase() === wanted) || options.find((o) => modelOptionName(o).toLowerCase() === wanted);
}

const LAYOUT_GAP = 48;
const LAYOUT_ROW_GAP = 120;

/** Storyboard-like layout: top row with texts and images (breakdown, characters); below, the shots from left to right. */
function storyboardRows(list: CanvasNodeData[]) {
    const top = list.filter((n) => n.type !== CanvasNodeType.Video);
    const shots = list.filter((n) => n.type === CanvasNodeType.Video);
    const topBottom = top.length ? Math.max(...top.map((n) => n.position.y + n.height)) : 0;
    return { top, shots, topBottom };
}

/** Free position for a new node based on its type (without overlapping existing ones). */
function freePosition(api: DirectorCanvasApi, x?: unknown, y?: unknown, nodeType: string = CanvasNodeType.Text) {
    if (typeof x === "number" && typeof y === "number") return { x, y };
    const { top, shots, topBottom } = storyboardRows(api.getSnapshot().nodes);
    if (nodeType === CanvasNodeType.Video) {
        const rowY = shots.length ? Math.min(...shots.map((n) => n.position.y)) : top.length ? topBottom + LAYOUT_ROW_GAP : 0;
        const right = shots.length ? Math.max(...shots.map((n) => n.position.x + n.width)) : 0;
        return { x: shots.length ? right + LAYOUT_GAP : 0, y: rowY };
    }
    const right = top.length ? Math.max(...top.map((n) => n.position.x + n.width)) : 0;
    const rowY = top.length ? Math.min(...top.map((n) => n.position.y)) : 0;
    return { x: top.length ? right + LAYOUT_GAP : 0, y: rowY };
}

/** Reorders the open canvas as a storyboard (canvas menu action). */
export function arrangeCurrentCanvasAsStoryboard() {
    const state = useDirectorStore.getState();
    const api = state.canvasApi;
    if (!api) return false;
    const project = state.projects.find((p) => p.canvasId === api.canvasId);
    layoutStoryboard(api, project?.shotOrder || []);
    return true;
}

/** Reorders the canvas as a storyboard: top row (texts, images) and shots in edit order, numbered. */
function layoutStoryboard(api: DirectorCanvasApi, shotOrder: string[]) {
    const nodes = api.getSnapshot().nodes;
    const { top, shots } = storyboardRows(nodes);
    const ops: CanvasAgentOp[] = [];
    let x = 0;
    const topHeight = top.length ? Math.max(...top.map((n) => n.height)) : 0;
    for (const node of top) {
        ops.push({ type: "update_node", id: node.id, patch: { position: { x, y: 0 } } });
        x += node.width + LAYOUT_GAP;
    }
    const ordered = [...shotOrder.map((id) => shots.find((n) => n.id === id)).filter((n): n is (typeof shots)[number] => Boolean(n)), ...shots.filter((n) => !shotOrder.includes(n.id))];
    x = 0;
    const y = top.length ? topHeight + LAYOUT_ROW_GAP : 0;
    ordered.forEach((node, index) => {
        const raw = nodes.find((n) => n.id === node.id);
        const baseTitle = (raw?.title || "Plano").replace(/^\d{1,2}\s*[·.\-–]\s*/, "");
        const numbered = shotOrder.includes(node.id) ? `${String(index + 1).padStart(2, "0")} · ${baseTitle}` : baseTitle;
        ops.push({ type: "update_node", id: node.id, patch: { position: { x, y }, title: numbered } });
        x += node.width + LAYOUT_GAP;
    });
    if (ops.length) api.applyOps(ops);
    window.dispatchEvent(new CustomEvent("utopia:canvas-fit"));
}

/** Shot transition (editor name + duration 0.2–2 s); unknown → undefined. */
function normalizeTransition(raw: unknown): ShotTransition | undefined {
    const value = typeof raw === "string" ? { type: raw } : raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
    const type = value && typeof value.type === "string" ? value.type : "";
    if (!(EDITOR_TRANSITIONS as readonly string[]).includes(type)) return undefined;
    const seconds = typeof value!.seconds === "number" ? Math.max(0.2, Math.min(2, value!.seconds)) : undefined;
    return { type, ...(seconds ? { seconds } : {}) };
}

/**
 * Runs `fn` with the Timeline project open in the editor (the given one or the Director project's). With the
 * editor visible, that one is used; otherwise the hidden editor, which exits the project when done.
 */
async function withTimelineProject<T>(projectId: string | undefined, fn: (api: DirectorTimelineApi) => Promise<T>): Promise<T> {
    const visible = useDirectorStore.getState().timelineApi;
    const api = visible || (await getHiddenTimelineApi());
    const wanted = projectId || currentDirectorProject(useDirectorStore.getState())?.timelineProjectId;
    if (wanted && ((await api.call("active-project").catch(() => null)) as { id?: string } | null)?.id !== wanted) {
        await api.call("open-project", { projectId: wanted });
        const startedAt = Date.now();
        // the editor opens the project in the background: wait for it to become active (max 20 s)
        while ((await new Promise((resolve) => window.setTimeout(resolve, 600)), ((await api.call("active-project").catch(() => null)) as { id?: string } | null)?.id !== wanted)) {
            if (Date.now() - startedAt > 20000) throw new Error("The Timeline has not opened project " + wanted);
        }
        await new Promise((resolve) => window.setTimeout(resolve, 800));
    }
    try {
        return await fn(api);
    } finally {
        if (!visible) await api.call("close-project").catch(() => undefined);
    }
}

async function withTimeline<T>(fn: (api: DirectorTimelineApi) => Promise<T>): Promise<T> {
    // If the Timeline tab is open, its editor is used (whatever the Director does shows on screen);
    // otherwise, a hidden editor sharing the same projects, so the canvas isn't abandoned.
    const visible = useDirectorStore.getState().timelineApi;
    return fn(visible || (await getHiddenTimelineApi()));
}

/**
 * Runs a tool and returns a serializable result (or throws). The Director no longer jumps to the canvas when writing
 * from the Timeline: if a tool needs the canvas and it isn't open, the project's canvas is opened and it's retried.
 */
export async function runDirectorTool(name: string, args: ToolArgs): Promise<unknown> {
    try {
        return await runTool(name, args);
    } catch (error) {
        if (!(error instanceof Error) || !error.message.startsWith(NO_CANVAS)) throw error;
        const project = currentDirectorProject(useDirectorStore.getState());
        if (!project) throw error;
        window.dispatchEvent(new CustomEvent("utopia:navigate", { detail: `/canvas/${project.canvasId}` }));
        const startedAt = Date.now();
        while (useDirectorStore.getState().canvasApi?.canvasId !== project.canvasId && Date.now() - startedAt < 8000) await new Promise((resolve) => window.setTimeout(resolve, 150));
        return runTool(name, args);
    }
}


async function runTool(name: string, args: ToolArgs): Promise<unknown> {
    switch (name) {
        case "canvas_wait": {
            // Waits for generations to finish without spending model turns (and listens to new dialogue voices)
            const api = requireCanvas();
            const wanted = Array.isArray(args.nodeIds) ? new Set(args.nodeIds.map(String)) : null;
            const timeoutMs = Math.min(900, Math.max(5, Number(args.timeoutSeconds) || 480)) * 1000;
            const startedAt = Date.now();
            const loading = () => api.getSnapshot().nodes.filter((node) => (!wanted || wanted.has(node.id)) && node.metadata?.status === "loading");
            await new Promise((resolve) => window.setTimeout(resolve, 2500));
            while (loading().length && Date.now() - startedAt < timeoutMs) await new Promise((resolve) => window.setTimeout(resolve, 2000));
            const nodes = api.getSnapshot().nodes.filter((node) => (wanted ? wanted.has(node.id) : node.type !== CanvasNodeType.Text));
            const stillGenerating = loading().map((node) => node.id);
            const project = currentDirectorProject(useDirectorStore.getState());
            const voiceQc: Record<string, string> = {};
            // canvas_wait listens to voices: dialogue ones with new content (no active listen) are checked in parallel
            const voices = nodes.filter((node) => node.type === CanvasNodeType.Audio && node.metadata?.audioKind === "dialogue" && node.metadata?.content && project && project.voiceQc?.[node.id]?.contentKey !== (node.metadata.storageKey || node.metadata.content));
            if (voices.length && project) {
                const { runVoiceQc: review, describeVoiceQc: describe } = await import("@/lib/director/voice-review");
                await Promise.all(
                    voices.map(async (node) => {
                        try {
                            const result = await review(node.id, api);
                            // Acceptable: not approved but with no serious defects (doesn't block the shot)
                            const acceptable = result.pass || (!result.pending && (result.naturalness ?? 0) >= 6 && (result.artifacts ?? 10) <= 3 && (result.transcriptMatch ?? 0) >= 7);
                            voiceQc[node.id] = `${result.pass ? "APROBADA" : acceptable ? "ACEPTABLE (no bloquea)" : "BLOCKS: fix it before using it in a shot"} · ${describe(result)}`;
                        } catch (error) {
                            voiceQc[node.id] = `not auditioned (${error instanceof Error ? error.message : String(error)})`;
                        }
                    }),
                );
            }
            return {
                waitedSeconds: Math.round((Date.now() - startedAt) / 1000),
                done: stillGenerating.length === 0,
                stillGenerating,
                nodes: nodes.map((node) => ({
                    id: node.id,
                    title: node.title,
                    type: node.type,
                    status: node.metadata?.status || "idle",
                    hasContent: Boolean(node.metadata?.content),
                    error: node.metadata?.errorDetails ? String(node.metadata.errorDetails).slice(0, 200) : undefined,
                    durationSeconds: node.metadata?.durationMs ? Math.round(node.metadata.durationMs / 100) / 10 : undefined,
                    ...(voiceQc[node.id] ? { voiceQc: voiceQc[node.id] } : {}),
                })),
                ...(Object.keys(voiceQc).length ? { voiceQcHint: "The voices have already been auditioned. A voice that BLOCKS (mispronounced text, artifacts) must be regenerated (canvas_update_node + canvas_generate) or switched to another voice BEFORE creating the spoken shot; ACCEPTABLE/APPROVED are used as is." } : {}),
            };
        }
        case "canvas_get_state": {
            const summary = summarizeSnapshot(requireCanvas());
            // Fish Audio balance (if a provider is configured): with 0 credits only s2.1-pro-free works
            const fish = fishAudioChannel(useConfigStore.getState().config);
            if (fish && summary.availableModels.audio.fish) {
                try {
                    const balance = await fetchFishBalance(fish);
                    summary.availableModels.audio.fish.credit = balance ? balance.total : null;
                    summary.availableModels.audio.fish.creditDetail = balance ? `plan ${balance.packageType || "-"}: ${balance.packageBalance}/${balance.packageTotal}${balance.packageEndsAt ? ` up to ${balance.packageEndsAt.slice(0, 10)}` : ""} · API credits: ${balance.apiCredit}` : null;
                } catch {
                    /* balance not readable */
                }
            }
            return summary;
        }
        case "canvas_add_text_node": {
            const api = requireCanvas();
            const id = nanoid();
            api.applyOps([{ type: "add_node", id, nodeType: CanvasNodeType.Text, title: String(args.title || "Nota"), position: freePosition(api, args.x, args.y), metadata: { content: String(args.content || "") } }]);
            return { nodeId: id };
        }
        case "canvas_add_image_node":
        case "canvas_add_video_node": {
            const api = requireCanvas();
            const isVideo = name === "canvas_add_video_node";
            const id = nanoid();
            const metadata: Record<string, unknown> = { prompt: String(args.prompt || ""), status: "idle" };
            if (typeof args.size === "string" && args.size) metadata.size = args.size;
            if (!isVideo && typeof args.referenceRole === "string" && REFERENCE_ROLES.includes(args.referenceRole)) metadata.referenceRole = args.referenceRole;
            if (!isVideo && typeof args.referenceSubject === "string" && args.referenceSubject) metadata.referenceSubject = args.referenceSubject;
            if (isVideo && typeof args.seconds === "number") metadata.seconds = String(args.seconds);
            const model = resolveDirectorModel(args.model, isVideo ? "video" : "image");
            if (model) metadata.model = model;
            if (isVideo && typeof args.generateAudio === "boolean") metadata.generateAudio = args.generateAudio ? "true" : "false";
            if (isVideo && Array.isArray(args.shots) && args.shots.length >= 2) {
                if (!/kling-v3$/i.test(modelOptionName(model || ""))) throw new Error("The multi_shot sequence is only documented for kling-v3 (choose model:'kling-v3').");
                const shots = (args.shots as Array<Record<string, unknown>>).slice(0, 6).map((shot) => ({ prompt: String(shot.prompt || "").slice(0, 512), seconds: Math.max(1, Math.round(Number(shot.seconds) || 3)) }));
                const total = shots.reduce((sum, shot) => sum + shot.seconds, 0);
                if (total > 15) throw new Error(`kling-v3 multi_shot admite 15 s en total (pedidos ${total} s): shorten the takes or split the sequence.`);
                metadata.multiShot = shots;
                metadata.seconds = String(total);
                if (!metadata.prompt) metadata.prompt = shots.map((shot) => shot.prompt).join(" ");
            }
            const ops: CanvasAgentOp[] = [{ type: "add_node", id, nodeType: isVideo ? CanvasNodeType.Video : CanvasNodeType.Image, title: String(args.title || (isVideo ? "Plano" : "Fotograma")), position: freePosition(api, args.x, args.y, isVideo ? CanvasNodeType.Video : CanvasNodeType.Image), metadata }];
            const refs = Array.isArray(args.referenceNodeIds) ? args.referenceNodeIds.map(String) : [];
            const existing = api.getSnapshot().nodes;
            const known = new Set(existing.map((n) => n.id));
            for (const ref of refs) if (known.has(ref)) ops.push({ type: "connect_nodes", fromNodeId: ref, toNodeId: id });
            let lipSyncModelFixed: string | undefined;
            let lipSyncSeconds: number | undefined;
            if (isVideo) {
                // Connected voice → NATIVE lip sync: the model generates the video with that voice and returns it inside the clip
                const voice = refs.map((ref) => existing.find((n) => n.id === ref)).find((n) => n?.type === CanvasNodeType.Audio && (n.metadata?.audioKind === "dialogue" || !n.metadata?.audioKind));
                if (voice) {
                    const available = selectableModelsByCapability(useConfigStore.getState().config, "video");
                    const lipSyncModel = embedsReferenceAudio(model) ? model : pickNativeLipSyncModel(available);
                    if (lipSyncModel && lipSyncModel !== model) {
                        metadata.model = lipSyncModel;
                        lipSyncModelFixed = `${model ? modelOptionName(model) : "default"} → ${modelOptionName(lipSyncModel)} (connected voice: the model generates the video with that voice and returns it inside the clip; no syncing afterwards)`;
                    }
                    metadata.generateAudio = "true";
                    metadata.silentVideo = false;
                    const voiceSeconds = (voice.metadata?.durationMs || 0) / 1000;
                    if (voiceSeconds) {
                        lipSyncSeconds = nativeLipSyncSeconds(voiceSeconds, lipSyncModel);
                        metadata.seconds = String(lipSyncSeconds);
                    }
                }
            }
            // Free duration (range without a fixed list) and no voice: generated 1 s longer than planned for the edit's head/tail trim
            let secondsGenerated: number | undefined;
            if (isVideo && typeof args.seconds === "number" && !metadata.multiShot) {
                const caps = findModelCapabilities(String(metadata.model || ""), "video");
                const hasVoice = refs.some((ref) => existing.find((n) => n.id === ref)?.type === CanvasNodeType.Audio);
                if (!hasVoice && caps?.durationRange && !caps.durations?.length && args.seconds + 1 <= caps.durationRange.max) {
                    secondsGenerated = args.seconds + 1;
                    metadata.seconds = String(secondsGenerated);
                }
            }
            if (args.generate === true) ops.push({ type: "run_generation", nodeId: id, mode: isVideo ? "video" : "image", prompt: String(args.prompt || "") });
            api.applyOps(ops);
            return {
                nodeId: id,
                connectedReferences: refs.filter((r) => known.has(r)),
                generating: args.generate === true,
                ...(lipSyncModelFixed ? { lipSyncModelFixed } : {}),
                ...(lipSyncSeconds ? { lipSyncSeconds, lipSyncNote: "the voice must last less than the shot: if too much is left over, the end of the clip ends up with no voice" } : {}),
                ...(secondsGenerated ? { secondsGenerated, note: "1 s more than the plan is generated for the head/tail trim of the assembly" } : {}),
            };
        }
        case "canvas_update_node": {
            const api = requireCanvas();
            const nodeId = String(args.nodeId || "");
            const node = api.getSnapshot().nodes.find((n) => n.id === nodeId);
            if (!node) throw new Error("Node not found: " + nodeId);
            const metadata: Record<string, unknown> = {};
            if (typeof args.prompt === "string") metadata[node.type === CanvasNodeType.Text ? "content" : "prompt"] = args.prompt;
            if (typeof args.size === "string") metadata.size = args.size;
            if (typeof args.seconds === "number") metadata.seconds = String(args.seconds);
            if (typeof args.referenceRole === "string" && REFERENCE_ROLES.includes(args.referenceRole)) metadata.referenceRole = args.referenceRole;
            if (typeof args.referenceSubject === "string") metadata.referenceSubject = args.referenceSubject || undefined;
            if (node.type === CanvasNodeType.Audio) {
                // Voice identity (model + voice) isn't touched here: only the performance of THIS line
                const character = currentDirectorProject()?.bible?.characters.find((c) => c.id === node.metadata?.referenceSubject);
                if (typeof args.instructions === "string") {
                    const base = voiceParamsFor(character).audioInstructions || "";
                    metadata.audioInstructions = [base, args.instructions.trim()].filter(Boolean).join(" ");
                }
                if (typeof args.speed === "number") metadata.audioSpeed = String(Math.min(4, Math.max(0.25, args.speed)));
                // Changing the character of a voice: applies that character's bible voice (model + voice)
                if (typeof args.characterId === "string" && args.characterId) {
                    const target = currentDirectorProject()?.bible?.characters.find((c) => c.id === args.characterId);
                    if (!target?.voice) throw new Error(`The character “${args.characterId}” does not exist or has no voice in the bible.`);
                    const params = voiceParamsFor(target);
                    metadata.referenceSubject = target.id;
                    metadata.audioVoice = target.voice.voiceId;
                    const voiceModel = resolveDirectorModel(target.voice.model, "audio");
                    if (voiceModel) metadata.model = voiceModel;
                    if (params.audioInstructions && typeof args.instructions !== "string") metadata.audioInstructions = params.audioInstructions;
                }
            }
            if (node.type === CanvasNodeType.Video && typeof args.generateAudio === "boolean") metadata.generateAudio = args.generateAudio ? "true" : "false";
            if (typeof args.model === "string" && args.model) {
                const model = resolveDirectorModel(args.model, node.type === CanvasNodeType.Video ? "video" : node.type === CanvasNodeType.Audio ? "audio" : "image");
                if (!model) throw new Error(`Modelo desconocido: ${args.model}. Consulta availableModels en canvas_get_state.`);
                metadata.model = model;
            }
            api.applyOps([{ type: "update_node", id: nodeId, patch: typeof args.title === "string" ? { title: args.title } : undefined, metadata }]);
            return { nodeId, updated: Object.keys(metadata).concat(typeof args.title === "string" ? ["title"] : []) };
        }
        case "canvas_connect_nodes": {
            const api = requireCanvas();
            api.applyOps([{ type: "connect_nodes", fromNodeId: String(args.fromNodeId), toNodeId: String(args.toNodeId) }]);
            return { ok: true };
        }
        case "canvas_generate": {
            const api = requireCanvas();
            const ids = Array.isArray(args.nodeIds) ? args.nodeIds.map(String) : [];
            const nodes = api.getSnapshot().nodes;
            const ops: CanvasAgentOp[] = [];
            const project = currentDirectorProject(useDirectorStore.getState());
            let shots = project?.shots;
            for (const id of ids) {
                const node = nodes.find((n) => n.id === id);
                if (!node) continue;
                // A dialogue voice is ALWAYS regenerated with the current voice from its character's bible (never the previous one)
                let voicePatch: CanvasNodeMetadata | undefined;
                const isDialogue = node.type === CanvasNodeType.Audio && (node.metadata?.audioKind === "dialogue" || (!node.metadata?.audioKind && Boolean(node.metadata?.audioVoice)));
                if (isDialogue && project?.shots) {
                    for (const shot of project.shots) {
                        const line = shot.dialogue?.find((l) => l.audioNodeId === id);
                        const voice = line ? project.bible?.characters.find((c) => c.id === line.characterId)?.voice : undefined;
                        if (line && voice?.voiceId && voice.voiceId !== node.metadata?.audioVoice) {
                            voicePatch = { audioVoice: voice.voiceId, ...(voice.model && modelOptionName(String(node.metadata?.model || "")) !== voice.model ? { model: resolveDirectorModel(voice.model, "audio") || node.metadata?.model } : {}) };
                            shots = (shots || []).map((s) => (s.id === shot.id ? { ...s, dialogue: s.dialogue?.map((l) => (l.id === line.id ? { ...l, voiceVersion: voice.version } : l)) } : s));
                        }
                    }
                }
                if (!voicePatch && isDialogue && project?.bible) {
                    const voice = project.bible.characters.find((c) => c.id === node.metadata?.referenceSubject)?.voice;
                    if (voice?.voiceId && voice.voiceId !== node.metadata?.audioVoice) voicePatch = { audioVoice: voice.voiceId, ...(voice.model && modelOptionName(String(node.metadata?.model || "")) !== voice.model ? { model: resolveDirectorModel(voice.model, "audio") || node.metadata?.model } : {}) };
                }
                // Regeneration in the same node: the result replaces the content (same id, version N)
                ops.push(...regenerateInPlaceOps(node, voicePatch ? { metadata: voicePatch } : undefined));
            }
            if (project && shots && shots !== project.shots) useDirectorStore.getState().updateProject(project.id, { shots });
            if (!ops.length) throw new Error("No valid node to generate");
            api.applyOps(ops);
            return { started: ops.map((op) => (op as { nodeId: string }).nodeId) };
        }
        case "canvas_delete_nodes": {
            const api = requireCanvas();
            const ids = Array.isArray(args.nodeIds) ? args.nodeIds.map(String) : [];
            api.applyOps([{ type: "delete_node", ids }]);
            return { deleted: ids };
        }
        case "canvas_arrange": {
            const api = requireCanvas();
            const snap = api.getSnapshot();
            const mode = String(args.mode || "auto");
            const project = currentDirectorProject(useDirectorStore.getState());
            if (mode === "auto") {
                const moves = computeAutoLayout(snap.nodes, snap.connections);
                if (moves.length) api.applyOps(moves.map((move) => ({ type: "update_node" as const, id: move.id, patch: { position: move.position } })));
                window.dispatchEvent(new CustomEvent("utopia:canvas-fit"));
                return { ok: true, mode, moved: moves.length };
            }
            if (mode === "storyboard") {
                layoutStoryboard(api, project?.shotOrder || []);
                return { ok: true, mode, shots: project?.shotOrder?.length || 0 };
            }
            const wanted = Array.isArray(args.nodeIds) && args.nodeIds.length ? args.nodeIds.map(String) : snap.nodes.filter((n) => n.metadata?.content || n.type === CanvasNodeType.Text).map((n) => n.id);
            const nodes = wanted.map((id) => snap.nodes.find((n) => n.id === id)).filter((n): n is CanvasNodeData => Boolean(n));
            if (!nodes.length) throw new Error("There are no nodes to order (check the nodeIds).");
            const columns = mode === "row" ? nodes.length : Math.max(1, Math.min(12, Math.round(Number(args.columns) || 4)));
            const originX = Math.min(...nodes.map((n) => n.position.x));
            const originY = Math.min(...nodes.map((n) => n.position.y));
            const colWidth = Math.max(...nodes.map((n) => n.width)) + LAYOUT_GAP;
            const rowHeight = Math.max(...nodes.map((n) => n.height)) + LAYOUT_GAP;
            const ops: CanvasAgentOp[] = nodes.map((node, index) => ({ type: "update_node" as const, id: node.id, patch: { position: { x: originX + (index % columns) * colWidth, y: originY + Math.floor(index / columns) * rowHeight } } }));
            api.applyOps(ops);
            window.dispatchEvent(new CustomEvent("utopia:canvas-fit"));
            return { ok: true, mode, moved: ops.length, columns };
        }
        case "image_upscale": {
            const api = requireCanvas();
            const snap = api.getSnapshot();
            const nodeId = String(args.nodeId || "");
            const node = snap.nodes.find((n) => n.id === nodeId);
            if (!node || node.type !== CanvasNodeType.Image || !node.metadata?.content) throw new Error(`Node ${nodeId} is not a generated or uploaded image (no content).`);
            const mode = String(args.mode || "local");
            if (mode === "local") {
                if (!api.upscaleNode) throw new Error("The current canvas does not expose local rescaling; open the project canvas and try again.");
                const target = Math.max(512, Math.min(4096, Math.round(Number(args.targetLongEdge) || 4096)));
                const childId = await api.upscaleNode(nodeId, { targetLongEdge: target, algorithm: "high" });
                if (!childId) throw new Error("Could not rescale (is the image already the same size or larger than the requested size?).");
                return { ok: true, mode, nodeId: childId, targetLongEdge: target, note: "Local rescale: interpolated pixels, no new detail; ideal for delivering at a larger size without changing anything." };
            }
            const config = useConfigStore.getState().config;
            const candidates = selectableModelsByCapability(config, "image").map(modelOptionName).filter((m) => { const c = findModelCapabilities(m, "image"); return Boolean(c?.image) && maxImageResolution(c).is4k; });
            const preferred = ["gemini-nano-banana-3", "gpt-image-2", "gemini-3-pro-image-preview", "nano-banana-pro", "gpt-image-2-official", "seedream-5-0-lite", "wan2.7-image-pro", "gemini-3.1-flash-image-preview"];
            const model = typeof args.model === "string" && args.model ? args.model : preferred.find((m) => candidates.includes(m)) || candidates[0];
            if (!model) throw new Error("No available image model supports reference + 4K; use mode:'local'.");
            const caps = findModelCapabilities(model, "image");
            const resolution = maxImageResolution(caps).value;
            const ratio = node.metadata.naturalWidth && node.metadata.naturalHeight ? `${node.metadata.naturalWidth}x${node.metadata.naturalHeight}` : node.metadata.size;
            const childId = nanoid();
            const prompt = "Upscale this exact image to maximum resolution. Reproduce the composition, subject, identity, pose, clothing, colors, lighting and background pixel-for-pixel; only add sharpness and fine natural detail. Do not add, remove or change anything.";
            const ops: CanvasAgentOp[] = [
                { type: "add_node", id: childId, nodeType: CanvasNodeType.Image, title: `${(node.title || "Image").slice(0, 40)} · 4K`, position: { x: node.position.x + node.width + 96, y: node.position.y }, metadata: { prompt, model: resolveModelForCapability(config, model, "image"), size: ratio, quality: resolution } },
                { type: "connect_nodes", fromNodeId: nodeId, toNodeId: childId },
            ];
            if (args.generate !== false) ops.push({ type: "run_generation", nodeId: childId, mode: "image" });
            api.applyOps(ops);
            return { ok: true, mode, nodeId: childId, model, resolution, note: "AI upscale: regenerates the image at high resolution from the original; check that the identity and details are preserved (qc_review_shot or by eye)." };
        }
        case "models_list": {
            const kind = String(args.kind || "image") === "video" ? "video" : "image";
            const config = useConfigStore.getState().config;
            const names = selectableModelsByCapability(config, kind).map(modelOptionName);
            const query = typeof args.query === "string" ? args.query.trim().toLowerCase() : "";
            const cards = names.map((m) => modelCard(m, kind)).filter((card) => !query || card.toLowerCase().includes(query));
            const docs = Object.fromEntries(names.map((m) => [m, findModelCapabilities(m, kind)?.docUrl]).filter(([, url]) => url));
            return { kind, count: cards.length, cards, docs: query ? undefined : docs, legend: "refs≤n = accepted reference images (roles in parentheses); 4K/4k = maximum resolution (upscale); notes = non-intuitive rules (see the model's ⓘ sheet)" };
        }
        case "canvas_set_reference_role": {
            const api = requireCanvas();
            const nodeId = String(args.nodeId || "");
            const role = String(args.role || "");
            if (!REFERENCE_ROLES.includes(role)) throw new Error("Papel desconocido: " + role + " (character | location | style | first_frame | last_frame)");
            const node = api.getSnapshot().nodes.find((n) => n.id === nodeId);
            if (!node || node.type !== CanvasNodeType.Image) throw new Error("Image node not found: " + nodeId);
            api.applyOps([{ type: "update_node", id: nodeId, metadata: { referenceRole: role as ReferenceRole, referenceSubject: typeof args.subject === "string" && args.subject ? args.subject : undefined } }]);
            return { nodeId, role, subject: args.subject || null };
        }
        case "project_set_bible": {
            const api = requireCanvas();
            const state = useDirectorStore.getState();
            const project = currentDirectorProject(state);
            if (!project) throw new Error("There is no active project in the Director.");
            const known = new Set(api.getSnapshot().nodes.map((n) => n.id));
            const previous = project.bible || { characters: [], locations: [], updatedAt: 0 };
            const characters = [...previous.characters];
            const ops: CanvasAgentOp[] = [];
            for (const raw of Array.isArray(args.characters) ? (args.characters as Array<Record<string, unknown>>) : []) {
                const id = String(raw.id || "").trim().toLowerCase().replace(/\s+/g, "-");
                if (!id) continue;
                const refNodeIds = (Array.isArray(raw.refNodeIds) ? raw.refNodeIds.map(String) : []).filter((n) => known.has(n));
                const masterNodeId = typeof raw.masterNodeId === "string" && known.has(raw.masterNodeId) ? raw.masterNodeId : undefined;
                const existing = characters.find((c) => c.id === id);
                const voiceRaw = raw.voice && typeof raw.voice === "object" ? (raw.voice as Record<string, unknown>) : null;
                let voice: CharacterVoice | undefined = existing?.voice;
                if (voiceRaw && typeof voiceRaw.model === "string" && typeof voiceRaw.voiceId === "string") {
                    const model = String(voiceRaw.model).split("::").pop() || "";
                    const voiceId = String(voiceRaw.voiceId).trim().toLowerCase();
                    const caps = findAudioCapabilities(model);
                    if (caps && caps.voices.length && !caps.voices.includes(voiceId)) throw new Error(`The voice “${voiceId}” does not exist in ${model}. Voces documentadas: ${caps.voices.join(", ")}.`);
                    if ((caps?.voiceLibrary || isFishAudioModelName(model)) && !isFishVoiceId(voiceId)) throw new Error(`${model} (Fish Audio) needs the 32-character id of a voice from its library: find it with audio_search_voices (language, gender, tags) and use its id as voiceId.`);
                    if (isFishVoiceId(voiceId)) useFishVoiceStore.getState().markUsed(voiceId);
                    const changed = !existing?.voice || existing.voice.model !== model || existing.voice.voiceId !== voiceId;
                    voice = {
                        model,
                        voiceId,
                        language: typeof voiceRaw.language === "string" ? voiceRaw.language : existing?.voice?.language,
                        accent: typeof voiceRaw.accent === "string" ? voiceRaw.accent : existing?.voice?.accent,
                        instructions: typeof voiceRaw.instructions === "string" ? voiceRaw.instructions : existing?.voice?.instructions,
                        speed: typeof voiceRaw.speed === "number" ? voiceRaw.speed : existing?.voice?.speed,
                        pronunciation: voiceRaw.pronunciation && typeof voiceRaw.pronunciation === "object" ? Object.fromEntries(Object.entries(voiceRaw.pronunciation as Record<string, unknown>).map(([k, v]) => [k, String(v)])) : existing?.voice?.pronunciation,
                        version: existing?.voice ? (changed ? existing.voice.version + 1 : existing.voice.version) : 1,
                    };
                }
                const next: BibleCharacter = {
                    id,
                    name: String(raw.name || existing?.name || id),
                    identity: String(raw.identity || existing?.identity || ""),
                    wardrobe: typeof raw.wardrobe === "string" ? raw.wardrobe : existing?.wardrobe,
                    variants: typeof raw.variants === "string" ? raw.variants : existing?.variants,
                    masterNodeId: masterNodeId || existing?.masterNodeId,
                    refNodeIds: Array.from(new Set([...(existing?.refNodeIds || []), ...refNodeIds])),
                    version: existing ? (existing.identity !== String(raw.identity || existing.identity) || (masterNodeId && masterNodeId !== existing.masterNodeId) ? existing.version + 1 : existing.version) : 1,
                    voice,
                };
                if (existing) characters[characters.indexOf(existing)] = next;
                else characters.push(next);
                for (const nodeId of [next.masterNodeId, ...next.refNodeIds].filter((n): n is string => Boolean(n))) ops.push({ type: "update_node", id: nodeId, metadata: { referenceRole: "character", referenceSubject: id } });
            }
            const locations = [...previous.locations];
            for (const raw of Array.isArray(args.locations) ? (args.locations as Array<Record<string, unknown>>) : []) {
                const id = String(raw.id || "").trim().toLowerCase().replace(/\s+/g, "-");
                if (!id) continue;
                const refNodeIds = (Array.isArray(raw.refNodeIds) ? raw.refNodeIds.map(String) : []).filter((n) => known.has(n));
                const existing = locations.find((l) => l.id === id);
                const next: BibleLocation = {
                    id,
                    name: String(raw.name || existing?.name || id),
                    description: String(raw.description || existing?.description || ""),
                    lighting: typeof raw.lighting === "string" ? raw.lighting : existing?.lighting,
                    ambience: typeof raw.ambience === "string" ? raw.ambience : existing?.ambience,
                    refNodeIds: Array.from(new Set([...(existing?.refNodeIds || []), ...refNodeIds])),
                    version: existing ? (existing.description !== String(raw.description || existing.description) ? existing.version + 1 : existing.version) : 1,
                };
                if (existing) locations[locations.indexOf(existing)] = next;
                else locations.push(next);
                for (const nodeId of next.refNodeIds) ops.push({ type: "update_node", id: nodeId, metadata: { referenceRole: "location", referenceSubject: id } });
            }
            const styleArg = args.style && typeof args.style === "object" ? (args.style as Record<string, unknown>) : null;
            const soundArg = styleArg?.sound && typeof styleArg.sound === "object" ? (styleArg.sound as Record<string, unknown>) : null;
            const style = styleArg
                ? {
                      look: String(styleArg.look || previous.style?.look || ""),
                      camera: typeof styleArg.camera === "string" ? styleArg.camera : previous.style?.camera,
                      negative: typeof styleArg.negative === "string" ? styleArg.negative : previous.style?.negative,
                      pace: typeof styleArg.pace === "string" ? styleArg.pace : previous.style?.pace,
                      sound: soundArg ? { ...(previous.style?.sound || {}), ...Object.fromEntries(Object.entries(soundArg).filter(([, v]) => typeof v === "string")) } : previous.style?.sound,
                  }
                : previous.style;
            if (ops.length) api.applyOps(ops);
            const bible = { characters, locations, style, updatedAt: Date.now() };
            const deliveryProfile = typeof args.deliveryProfile === "string" && DELIVERY_PROFILES[args.deliveryProfile] ? args.deliveryProfile : project.deliveryProfile;
            state.updateProject(project.id, { bible, deliveryProfile });
            // Shots generated with an older version of some entity → warn (versions aren't mixed without saying so)
            const stale = (project.shots || []).filter((shot) => Object.entries(shot.refVersions || {}).some(([id, version]) => (characters.find((c) => c.id === id)?.version ?? locations.find((l) => l.id === id)?.version ?? version) !== version)).map((shot) => shot.id);
            const staleDialogue = (project.shots || []).flatMap((shot) => (shot.dialogue || []).filter((line) => line.voiceVersion !== undefined && characters.find((c) => c.id === line.characterId)?.voice && characters.find((c) => c.id === line.characterId)!.voice!.version !== line.voiceVersion).map((line) => line.id));
            const speaking = characters.filter((c) => !c.voice).map((c) => c.id);
            // Voice changed: voice nodes with the character's PREVIOUS voice switch to the new one (they must be regenerated)
            const replacedVoices = new Map<string, string>();
            for (const character of characters) {
                const before = previous.characters.find((c) => c.id === character.id)?.voice?.voiceId;
                if (before && character.voice?.voiceId && before !== character.voice.voiceId) replacedVoices.set(before, character.id);
            }
            const staleVoiceNodes: string[] = [];
            if (replacedVoices.size) {
                const voiceOps: CanvasAgentOp[] = [];
                for (const node of api.getSnapshot().nodes) {
                    const characterId = node.type === CanvasNodeType.Audio && node.metadata?.audioKind !== "voiceDesign" ? replacedVoices.get(String(node.metadata?.audioVoice || "")) : undefined;
                    const voice = characterId ? characters.find((c) => c.id === characterId)?.voice : undefined;
                    if (!characterId || !voice) continue;
                    const voiceModel = resolveDirectorModel(voice.model, "audio");
                    voiceOps.push({ type: "update_node", id: node.id, metadata: { audioVoice: voice.voiceId, referenceSubject: characterId, ...(voiceModel ? { model: voiceModel } : {}) } });
                    staleVoiceNodes.push(node.id);
                }
                if (voiceOps.length) api.applyOps(voiceOps);
            }
            return { ok: true, bible, deliveryProfile: deliveryProfile || DEFAULT_DELIVERY_PROFILE, staleShots: stale, staleDialogue, ...(staleVoiceNodes.length ? { staleVoiceNodes, staleVoiceHint: "These voice nodes had the character's previous voice: they already have the new one; regenerate them with canvas_generate before using them in a shot." } : {}), charactersWithoutVoice: speaking, hint: [stale.length ? "These shots were generated with an earlier version of the bible: regenerate them or confirm with the user that they stay." : "", staleDialogue.length ? "These lines were recorded with an earlier voice: regenerate them." : ""].filter(Boolean).join(" ") || undefined };
        }
        case "project_set_shots": {
            const api = requireCanvas();
            const state = useDirectorStore.getState();
            const project = currentDirectorProject(state);
            if (!project) throw new Error("There is no active project in the Director.");
            const known = new Set(api.getSnapshot().nodes.map((n) => n.id));
            const bible = project.bible;
            const versions: Record<string, number> = {};
            for (const c of bible?.characters || []) versions[c.id] = c.version;
            for (const l of bible?.locations || []) versions[l.id] = l.version;
            const shots: ShotSpec[] = (Array.isArray(args.shots) ? (args.shots as Array<Record<string, unknown>>) : [])
                .filter((raw) => known.has(String(raw.nodeId || "")))
                .map((raw, index) => {
                    const characters = Array.isArray(raw.characters) ? raw.characters.map(String) : undefined;
                    const location = typeof raw.location === "string" ? raw.location : undefined;
                    const refVersions: Record<string, number> = {};
                    for (const id of [...(characters || []), ...(location ? [location] : [])]) if (versions[id]) refVersions[id] = versions[id];
                    const shotId = String(raw.id || `S${index + 1}`);
                    const previousShot = project.shots?.find((s) => s.id === shotId || s.nodeId === String(raw.nodeId));
                    const dialogue: DialogueLine[] | undefined = Array.isArray(raw.dialogue)
                        ? (raw.dialogue as Array<Record<string, unknown>>)
                              .filter((line) => typeof line.text === "string" && line.text.trim())
                              .map((line, li) => {
                                  const id = String(line.id || `${shotId}-${String.fromCharCode(97 + li)}`);
                                  const prev = previousShot?.dialogue?.find((d) => d.id === id);
                                  const characterId = String(line.characterId || "narrator");
                                  const audioNodeId = typeof line.audioNodeId === "string" && known.has(line.audioNodeId) ? line.audioNodeId : prev?.audioNodeId && known.has(prev.audioNodeId) ? prev.audioNodeId : undefined;
                                  return { id, characterId, text: String(line.text).trim(), delivery: typeof line.delivery === "string" ? line.delivery : prev?.delivery, at: typeof line.at === "number" ? line.at : prev?.at, lipSync: line.lipSync === true, audioNodeId, voiceVersion: audioNodeId ? (prev?.audioNodeId === audioNodeId ? prev?.voiceVersion : bible?.characters.find((c) => c.id === characterId)?.voice?.version) : undefined };
                              })
                        : previousShot?.dialogue;
                    const audioRaw = raw.audio && typeof raw.audio === "object" ? (raw.audio as Record<string, unknown>) : null;
                    const audio: ShotAudio | undefined = audioRaw
                        ? {
                              native: audioRaw.native === "none" || audioRaw.native === "ambience" || audioRaw.native === "full" ? audioRaw.native : audioRaw.voiceMode === "native" ? "full" : dialogue?.length ? "none" : undefined,
                              voiceMode: audioRaw.voiceMode === "native" || audioRaw.voiceMode === "external" || audioRaw.voiceMode === "externalLipSync" ? audioRaw.voiceMode : dialogue?.length ? (dialogue.some((l) => l.lipSync) ? "externalLipSync" : "external") : undefined,
                              ambience: typeof audioRaw.ambience === "string" ? audioRaw.ambience : undefined,
                              ambienceNodeId: typeof audioRaw.ambienceNodeId === "string" && known.has(audioRaw.ambienceNodeId) ? audioRaw.ambienceNodeId : previousShot?.audio?.ambienceNodeId,
                              sfx: Array.isArray(audioRaw.sfx) ? (audioRaw.sfx as Array<Record<string, unknown>>).map((fx, fi) => ({ id: String(fx.id || `${shotId}-fx${fi + 1}`), description: String(fx.description || ""), at: Number(fx.at) || 0, audioNodeId: typeof fx.audioNodeId === "string" && known.has(fx.audioNodeId) ? fx.audioNodeId : undefined })) : previousShot?.audio?.sfx,
                              musicCue: typeof audioRaw.musicCue === "string" ? audioRaw.musicCue : undefined,
                              silence: audioRaw.silence === true,
                          }
                        : previousShot?.audio || (dialogue?.length ? { native: "none" } : undefined);
                    return {
                        id: shotId,
                        nodeId: String(raw.nodeId),
                        scene: String(raw.scene || ""),
                        intent: typeof raw.intent === "string" ? raw.intent : undefined,
                        why: typeof raw.why === "string" ? raw.why : undefined,
                        dialogue,
                        audio,
                        seconds: typeof raw.seconds === "number" ? raw.seconds : undefined,
                        size: typeof raw.size === "string" ? raw.size : undefined,
                        camera: typeof raw.camera === "string" ? raw.camera : undefined,
                        action: typeof raw.action === "string" ? raw.action : undefined,
                        characters,
                        location,
                        continuity: typeof raw.continuity === "string" ? raw.continuity : undefined,
                        keyframeNodeId: typeof raw.keyframeNodeId === "string" && known.has(raw.keyframeNodeId) ? raw.keyframeNodeId : undefined,
                        model: typeof raw.model === "string" ? raw.model : undefined,
                        transition: normalizeTransition(raw.transition) ?? previousShot?.transition,
                        refVersions,
                    };
                });
            if (!Array.isArray(args.shots) || !args.shots.length) throw new Error("The call arrived without `shots` (if the response was cut off for length, send the plan in batches: 3–4 shots per call with append:true, and musicCues in the last one).");
            if (!shots.length) throw new Error(`No shot with a valid nodeId: nodeIds must be ids of existing VIDEO nodes on the canvas (canvas_get_state). Received: ${(args.shots as Array<Record<string, unknown>>).map((r) => String(r.nodeId || "?")).join(", ").slice(0, 300)}.`);
            // append:true → already locked shots are kept (same id or nodeId = replaced) and new ones are appended at the end
            const merged: ShotSpec[] = args.append === true && project.shots?.length ? [...project.shots.map((old) => shots.find((n) => n.id === old.id || n.nodeId === old.nodeId) || old), ...shots.filter((n) => !project.shots!.some((old) => old.id === n.id || old.nodeId === n.nodeId))] : shots;
            shots.splice(0, shots.length, ...merged);
            // Spoken shots with lip sync: only NATIVE lip sync models (the voice is inside the clip); otherwise the model is corrected
            const lipSyncModelFixed: string[] = [];
            const nativeLipSync = pickNativeLipSyncModel(selectableModelsByCapability(useConfigStore.getState().config, "video"));
            const canvasNodes = api.getSnapshot().nodes;
            for (const shot of shots) {
                if (!shot.dialogue?.some((line) => line.lipSync)) continue;
                const nodeModel = canvasNodes.find((n) => n.id === shot.nodeId)?.metadata?.model;
                const current = shot.model || (nodeModel ? modelOptionName(nodeModel) : "");
                if ((current && embedsReferenceAudio(current)) || !nativeLipSync) continue;
                const target = modelOptionName(nativeLipSync);
                lipSyncModelFixed.push(`${shot.id}: ${current || "no model"} → ${target}`);
                shot.model = target;
                shot.why = `${shot.why || ""} → native lip sync: ${target} (generates the video with the voice and returns it inside the clip)`.trim();
                const node = canvasNodes.find((n) => n.id === shot.nodeId);
                if (node && !node.metadata?.content && node.metadata?.status !== "loading") api.applyOps([{ type: "update_node", id: shot.nodeId, metadata: { model: nativeLipSync } }]);
            }
            const musicCues: MusicCue[] | undefined = Array.isArray(args.musicCues)
                ? (args.musicCues as Array<Record<string, unknown>>)
                      .filter((cue) => typeof cue.id === "string" && Array.isArray(cue.shotIds))
                      .map((cue) => {
                          const prev = project.musicCues?.find((c) => c.id === cue.id);
                          const shotIds = (cue.shotIds as unknown[]).map(String).filter((id) => shots.some((s) => s.id === id));
                          return { id: String(cue.id), shotIds, prompt: String(cue.prompt || prev?.prompt || ""), instrumental: cue.instrumental !== false, seconds: typeof cue.seconds === "number" ? cue.seconds : shotIds.reduce((sum, id) => sum + (shots.find((s) => s.id === id)?.seconds || 0), 0) + 2, audioNodeId: typeof cue.audioNodeId === "string" && known.has(cue.audioNodeId) ? cue.audioNodeId : prev?.audioNodeId, duckDb: typeof cue.duckDb === "number" ? cue.duckDb : prev?.duckDb, volumeDb: typeof cue.volumeDb === "number" ? cue.volumeDb : prev?.volumeDb, fadeInSeconds: typeof cue.fadeInSeconds === "number" ? cue.fadeInSeconds : prev?.fadeInSeconds, fadeOutSeconds: typeof cue.fadeOutSeconds === "number" ? cue.fadeOutSeconds : prev?.fadeOutSeconds };
                      })
                : project.musicCues;
            const ids = shots.map((shot) => shot.nodeId);
            const title = String(args.title || project.name || "Proyecto").slice(0, 80);
            api.renameCanvas(title);
            layoutStoryboard(api, ids);
            // Reviews (qc) of shots that remain in the plan are kept: the check is only repeated if the video changed (contentKey)
            const keptQc = Object.fromEntries(Object.entries(project.qc || {}).filter(([nodeId]) => ids.includes(nodeId)));
            // Edit style (cut · smooth · cinematic) and exact requested duration: the edit fits that duration
            const editStyle = ["cut", "smooth", "cinematic"].includes(String(args.editStyle || "")) ? (String(args.editStyle) as "cut" | "smooth" | "cinematic") : project.editStyle;
            const targetSeconds = typeof args.targetSeconds === "number" && args.targetSeconds > 0 ? Math.round(args.targetSeconds * 10) / 10 : project.targetSeconds;
            state.updateProject(project.id, { name: title, shotOrder: ids, shots, musicCues, qc: keptQc, status: "generating", continuityCheck: args.continuityCheck !== false, ...(editStyle ? { editStyle } : {}), ...(targetSeconds ? { targetSeconds } : {}) });
            // Episode codes (E01_S01_P01) as the node title, so the user and the Director can find each shot
            const renameOps: CanvasAgentOp[] = api.getSnapshot().nodes.flatMap((node): CanvasAgentOp[] => {
                const shot = shots.find((s) => s.nodeId === node.id);
                return shot && EPISODE_SHOT_CODE.test(shot.id) && node.title !== shot.id ? [{ type: "update_node", id: node.id, patch: { title: shot.id } }] : [];
            });
            if (renameOps.length) api.applyOps(renameOps);
            const plannedSeconds = Math.round(shots.reduce((sum, shot) => sum + (shot.seconds || 0), 0) * 10) / 10;
            // Dialogue that doesn't fit: warned here (the edit gate blocks it) so the Director adjusts the duration BEFORE generating video
            const voices: Record<string, { speed?: number }> = {};
            for (const c of bible?.characters || []) if (c.voice) voices[c.id] = { speed: c.voice.speed };
            // With the voices already generated, their actual duration is used
            const audioSeconds: Record<string, number> = {};
            for (const node of api.getSnapshot().nodes) if (node.type === CanvasNodeType.Audio && node.metadata?.durationMs) audioSeconds[node.id] = node.metadata.durationMs / 1000;
            const tooShort = shots.filter((shot) => shot.dialogue?.length && shot.seconds && requiredShotSeconds(shot, voices, audioSeconds) > shot.seconds + 0.25).map((shot) => ({ id: shot.id, seconds: shot.seconds, needed: requiredShotSeconds(shot, voices, audioSeconds) }));
            const missingVoice = Array.from(new Set(shots.flatMap((shot) => (shot.dialogue || []).map((l) => l.characterId)).filter((id) => id !== "narrator" && !bible?.characters.find((c) => c.id === id)?.voice)));
            const pendingAudio = shots.flatMap((shot) => (shot.dialogue || []).filter((l) => !l.audioNodeId).map((l) => l.id));
            return {
                ok: true,
                title,
                shots: shots.length,
                plannedSeconds,
                ...(targetSeconds ? { targetSeconds, durationMismatch: Math.abs(plannedSeconds - targetSeconds) > 0.05 ? `Shots locked in so far: ${plannedSeconds} s de ${targetSeconds} s. If batches are still missing, continue with append:true; if they are all there, adjust durations (the edit syncs up the same either way to ${targetSeconds} s).` : undefined } : {}),
                musicCues: musicCues?.length || 0,
                continuityCheck: args.continuityCheck !== false,
                lipSyncModelFixed,
                dialogueTooLong: tooShort,
                charactersWithoutVoice: missingVoice,
                dialogueWithoutAudio: pendingAudio,
                autoAssembly: "SIAMANG watches over the generations, checks visual continuity (qc) and sound continuity (project_audio_check) and assembles the Timeline by tracks (video, dialogue, ambience, effects, music) once everything is approved.",
            };
        }
        case "canvas_add_audio_node": {
            const api = requireCanvas();
            const state = useDirectorStore.getState();
            const project = currentDirectorProject(state);
            const kind = String(args.kind || "dialogue");
            // Multi-speaker dialogue (Fish Audio S2/drama): several turns with each character's bible voice in a single audio
            const turnsRaw = Array.isArray(args.turns) ? (args.turns as Array<Record<string, unknown>>) : [];
            const turns = turnsRaw
                .map((turn) => {
                    const c = project?.bible?.characters.find((ch) => ch.id === String(turn.characterId || ""));
                    if (!c?.voice) throw new Error(`The character “${String(turn.characterId || "?")}” has no voice in the bible (turns).`);
                    if (!isFishVoiceId(c.voice.voiceId) || !isFishAudioModelName(c.voice.model)) throw new Error(`«${c.name}”: multi-speaker dialogue in a single audio is only documented for Fish Audio voices (S2/drama); its voice is ${c.voice.model}/${c.voice.voiceId}.`);
                    return { voice: c.voice.voiceId, text: String(turn.text || "").trim(), cue: [c.voice.instructions, typeof turn.delivery === "string" ? turn.delivery : ""].map((v) => (v || "").trim().replace(/\.$/, "")).filter(Boolean).join("; ") || undefined, characterId: c.id, lineId: typeof turn.lineId === "string" ? turn.lineId : undefined };
                })
                .filter((t) => t.text);
            const text = turns.length ? turns.map((t) => t.text).join(" ") : String(args.text || "").trim();
            if (!text) throw new Error("Missing text.");
            const character = project?.bible?.characters.find((c) => c.id === String(args.characterId || (turns[0]?.characterId ?? "")));
            const id = nanoid();
            const metadata: Record<string, unknown> = { prompt: text, status: "idle", audioKind: kind };
            if (kind === "dialogue" && turns.length) {
                const first = project!.bible!.characters.find((c) => c.id === turns[0].characterId)!;
                const model = resolveDirectorModel(first.voice!.model, "audio");
                if (model) metadata.model = model;
                metadata.audioVoice = first.voice!.voiceId;
                metadata.audioTurns = turns.map((t) => ({ voice: t.voice, text: t.text, cue: t.cue, characterId: t.characterId, lineId: t.lineId }));
                const pron = Object.assign({}, ...turns.map((t) => project!.bible!.characters.find((c) => c.id === t.characterId)?.voice?.pronunciation || {}));
                const items = fishPronunciationItems(pron);
                if (items.length) metadata.audioPronunciation = Object.fromEntries(items.map((i) => [i.key, i.value]));
                metadata.referenceSubject = first.id;
            } else if (kind === "dialogue") {
                const params = voiceParamsFor(character, { delivery: typeof args.delivery === "string" ? args.delivery : undefined });
                const model = resolveDirectorModel(params.model || args.model, "audio") || resolveDirectorModel(args.model, "audio");
                if (model) metadata.model = model;
                const voice = params.audioVoice || (typeof args.voice === "string" ? args.voice.toLowerCase() : "");
                if (voice) metadata.audioVoice = voice;
                if (params.audioSpeed) metadata.audioSpeed = params.audioSpeed;
                const extra = typeof args.instructions === "string" ? args.instructions : "";
                const instructions = [params.audioInstructions, extra].filter(Boolean).join(" ");
                if (instructions) metadata.audioInstructions = instructions;
                if (character) metadata.referenceSubject = character.id;
                if (character && !character.voice) throw new Error(`The character “${character.name}” has no voice in the bible: set voice in project_set_bible before recording its dialogue.`);
                // Fish Audio: pronunciation of bible names (only entries in phonetic alphabet) → inline dictionary
                if (character?.voice?.pronunciation && isFishAudioModelName(character.voice.model)) {
                    const items = fishPronunciationItems(character.voice.pronunciation);
                    if (items.length) metadata.audioPronunciation = Object.fromEntries(items.map((i) => [i.key, i.value]));
                }
            } else {
                const model = resolveDirectorModel(args.model, "audio") || (kind === "music" ? resolveDirectorModel("suno", "audio") : undefined);
                if (model) metadata.model = model;
                if (typeof args.seconds === "number") metadata.seconds = String(args.seconds);
                if (kind === "music" && args.instrumental !== false) metadata.prompt = `${text} (instrumental, no vocals)`;
            }
            if (typeof args.shotId === "string") metadata.shotId = args.shotId;
            const ops: CanvasAgentOp[] = [{ type: "add_node", id, nodeType: CanvasNodeType.Audio, title: String(args.title || (kind === "dialogue" ? `Voz · ${character?.name || "narrador"}` : kind === "music" ? "Music" : kind === "ambience" ? "Ambiente" : "Efecto")), position: freePosition(api, undefined, undefined, CanvasNodeType.Audio), metadata }];
            if (args.generate === true) ops.push({ type: "run_generation", nodeId: id, mode: "audio", prompt: String(metadata.prompt) });
            api.applyOps(ops);
            // Link to the plan's line (if any) so the edit and checks can find it
            if (project && typeof args.shotId === "string" && kind === "dialogue") {
                const lineIds = new Set<string>([...(typeof args.lineId === "string" ? [args.lineId] : []), ...turns.map((t) => t.lineId).filter((v): v is string => Boolean(v))]);
                if (lineIds.size) {
                    const shots = (project.shots || []).map((shot) => (shot.id !== args.shotId ? shot : { ...shot, dialogue: (shot.dialogue || []).map((line) => (lineIds.has(line.id) ? { ...line, audioNodeId: id, voiceVersion: project.bible?.characters.find((c) => c.id === line.characterId)?.voice?.version } : line)) }));
                    state.updateProject(project.id, { shots });
                }
            }
            if (project && kind === "music" && typeof args.shotId === "string") {
                const cues = (project.musicCues || []).map((cue) => (cue.id === args.shotId ? { ...cue, audioNodeId: id } : cue));
                state.updateProject(project.id, { musicCues: cues });
            }
            if (project && kind === "ambience" && typeof args.shotId === "string") {
                const shots = (project.shots || []).map((shot) => (shot.id !== args.shotId ? shot : { ...shot, audio: { ...(shot.audio || {}), ambienceNodeId: id } }));
                state.updateProject(project.id, { shots });
            }
            const speechSeconds = kind === "dialogue" ? Math.round(requiredShotSeconds({ id: "x", nodeId: "x", scene: "", dialogue: [{ id: "l", characterId: character?.id || "narrator", text }] }, character?.voice ? { [character.id]: { speed: character.voice.speed } } : undefined) * 10) / 10 : undefined;
            return { nodeId: id, kind, model: metadata.model ? modelOptionName(String(metadata.model)) : undefined, voice: metadata.audioVoice, turns: turns.length || undefined, pronunciation: metadata.audioPronunciation, estimatedSpeechSeconds: speechSeconds, generating: args.generate === true, note: kind === "ambience" || kind === "sfx" ? "Media Gateway does not document an effects/ambience model among the integrated ones: this node will only work if the chosen model generates non-musical audio." : undefined };
        }
        case "audio_transcribe": {
            const api = requireCanvas();
            const channel = fishAudioChannel(useConfigStore.getState().config);
            if (!channel) throw new Error("No Fish Audio provider is configured: transcription uses its ASR.");
            const node = api.getSnapshot().nodes.find((n) => n.id === String(args.nodeId || ""));
            if (!node || node.type !== CanvasNodeType.Audio || !node.metadata?.content) throw new Error("Audio node without content: " + String(args.nodeId || ""));
            const blob = await (await fetch(node.metadata.content)).blob();
            const result = await transcribeWithFish(channel, blob, { timestamps: true, language: typeof args.language === "string" ? args.language : undefined, pro: args.pro === true });
            return { nodeId: node.id, model: args.pro === true ? "transcribe-1-pro" : "transcribe-1", text: result.text, durationSeconds: result.duration, language: result.language, segments: result.segments, cost: "0,36 $/hora de audio (redondeo al segundo)" };
        }
        case "audio_clone_voice": {
            const api = requireCanvas();
            const channel = fishAudioChannel(useConfigStore.getState().config);
            if (!channel) throw new Error("No Fish Audio provider is configured.");
            const ids = Array.isArray(args.audioNodeIds) ? args.audioNodeIds.map(String) : [];
            const nodes = api.getSnapshot().nodes.filter((n) => ids.includes(n.id) && n.type === CanvasNodeType.Audio && n.metadata?.content);
            if (!nodes.length) throw new Error("Audio nodes with content are needed as samples.");
            const samples: Blob[] = [];
            for (const node of nodes.slice(0, 20)) samples.push(await (await fetch(String(node.metadata!.content))).blob());
            const voice = await createFishVoice(channel, { title: String(args.title || "Voz clonada"), samples, texts: Array.isArray(args.texts) ? args.texts.map(String) : undefined });
            return { voiceId: voice.id, title: voice.title, model: "s2.1-pro", note: "Private voice created instantly in Fish Audio (train_mode fast). Use it as voice.voiceId in project_set_bible with a Fish model (s2.1-pro / s2.1-pro-free). Remind the user that they need permission from the person being cloned." };
        }
        case "audio_design_voice": {
            const api = requireCanvas();
            const channel = fishAudioChannel(useConfigStore.getState().config);
            if (!channel) throw new Error("No Fish Audio provider is configured.");
            const candidates = await designFishVoice(channel, { instruction: String(args.instruction || ""), language: typeof args.language === "string" ? args.language : undefined, referenceText: typeof args.referenceText === "string" ? args.referenceText : undefined, n: typeof args.n === "number" ? args.n : undefined });
            if (!candidates.length) throw new Error("Fish Audio returned no candidates.");
            const created: Array<{ signature: string; nodeId: string; durationMs: number }> = [];
            const ops: CanvasAgentOp[] = [];
            for (const candidate of candidates) {
                const binary = atob(candidate.audioBase64);
                const bytes = new Uint8Array(binary.length);
                for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
                const uploaded = await uploadMediaFile(new Blob([bytes], { type: "audio/wav" }), "audio");
                const nodeId = nanoid();
                ops.push({ type: "add_node", id: nodeId, nodeType: CanvasNodeType.Audio, title: `Designed voice · ${candidate.index + 1}`, position: freePosition(api, undefined, undefined, CanvasNodeType.Audio), metadata: { ...audioMetadata(uploaded), prompt: String(args.instruction || ""), audioKind: "voiceDesign", voiceDesignSignature: candidate.id } });
                created.push({ signature: candidate.id, nodeId, durationMs: candidate.durationMs || uploaded.durationMs || 0 });
            }
            api.applyOps(ops);
            return { candidates: created, cost: "$0.01 per request (not per candidate)", next: "Ask the user to listen to the “Designed voice · n” nodes and save the chosen one with audio_save_designed_voice(signature, title)." };
        }
        case "audio_save_designed_voice": {
            const channel = fishAudioChannel(useConfigStore.getState().config);
            if (!channel) throw new Error("No Fish Audio provider is configured.");
            const signature = String(args.signature || "");
            // Fish stores the voice from the signature AND the sample of the chosen candidate (node “Designed voice · n”)
            const candidate = requireCanvas()
                .getSnapshot()
                .nodes.find((n) => (args.nodeId && n.id === String(args.nodeId)) || (signature && n.metadata?.voiceDesignSignature === signature));
            if (!candidate?.metadata?.content) throw new Error("I can't find the “Designed voice” node with that signature on the canvas (pass the candidate's nodeId).");
            if (!String(candidate.metadata.voiceDesignSignature || signature).startsWith("v1:")) throw new Error("That candidate was created with an older version of SIAMANG and doesn't store the valid Fish signature: design the voice again with audio_design_voice and save the new candidate.");
            const sample = await (await fetch(String(candidate.metadata.content))).blob();
            const voice = await createFishVoiceFromDesign(channel, { title: String(args.title || "Designed voice"), signature: String(candidate.metadata.voiceDesignSignature || signature), sample });
            return { voiceId: voice.id, title: voice.title, note: "Voice saved in Fish Audio (voice_design_signatures). Use it as voice.voiceId in project_set_bible." };
        }
        case "audio_search_voices": {
            const channel = fishAudioChannel(useConfigStore.getState().config);
            if (!channel) throw new Error("No Fish Audio provider is configured (Settings → Providers: URL https://api.fish.audio and key).");
            const limit = Math.max(1, Math.min(30, Number(args.limit) || 15));
            // Twice as many are requested to offset voices imitating characters or real people (they're discarded)
            const result = await searchFishVoices(channel, { title: typeof args.query === "string" ? args.query : undefined, language: typeof args.language === "string" && !args.own ? args.language : undefined, tag: typeof args.tag === "string" ? args.tag : undefined, self: args.own === true, pageSize: Math.min(60, limit * 2) });
            const allowed = result.voices.filter((v) => !isImitationVoice(v));
            const excludedImitations = result.voices.length - allowed.length;
            return { total: result.total, excludedImitations, voices: allowed.slice(0, limit).map((v) => ({ id: v.id, title: v.title, languages: v.languages, tags: v.tags.slice(0, 8), author: v.author, own: v.own || false, sample: v.sample })), note: "Voices that imitate characters, voice actors or real people have been removed (excludedImitations); don't use them even if you know them. If none fit, design one with audio_design_voice. Use the id as the bible's voiceId with a Fish Audio model (s2.1-pro; s2.1-pro-free is free). The emotion of each line (delivery) is sent as a bracketed cue at the start of the text." };
        }
        case "qc_review_voice": {
            const api = requireCanvas();
            const nodeId = String(args.nodeId || "");
            const result = await runVoiceQc(nodeId, api);
            return { nodeId, pending: result.pending === true, pass: result.pass, summary: describeVoiceQc(result), naturalness: result.naturalness, prosody: result.prosody, pronunciation: result.pronunciation, pacing: result.pacing, emotionFit: result.emotionFit, artifacts: result.artifacts, transcript: result.transcript, transcriptMatch: result.transcriptMatch, language: result.language, notes: result.notes, attempts: result.attempts, thresholds: { naturalness: 7, artifacts: 3, transcriptMatch: 8 }, disclaimer: result.pending ? "No model with audio input on the channel: naturalness is NOT validated (pending)." : "Audio model listening: probabilistic perceptual evaluation." };
        }
        case "plan_pick_model": {
            const config = useConfigStore.getState().config;
            const available = selectableModelsByCapability(config, "video").map(modelOptionName);
            const req: ShotRequirements = {
                characters: Number(args.characters) || 0,
                viewsPerCharacter: Number(args.viewsPerCharacter) || 1,
                keyframe: args.keyframe === true,
                lastFrame: args.lastFrame === true,
                dialogueAudio: args.dialogueAudio === true || args.voiceMode === "externalLipSync",
                voiceMode: args.voiceMode === "native" || args.voiceMode === "external" || args.voiceMode === "externalLipSync" ? args.voiceMode : undefined,
                sequenceShots: typeof args.sequenceShots === "number" ? args.sequenceShots : undefined,
                speakerAcrossShots: args.speakerAcrossShots === true,
                nativeAudio: args.nativeAudio === "none" || args.nativeAudio === "ambience" || args.nativeAudio === "full" ? args.nativeAudio : undefined,
                seconds: typeof args.seconds === "number" ? args.seconds : undefined,
                aspect: typeof args.aspect === "string" ? args.aspect : undefined,
            };
            const ranked = rankVideoModels(available, req);
            return { requirements: req, recommended: ranked.filter((r) => r.ok).slice(0, 5), excluded: ranked.filter((r) => !r.ok).map((r) => ({ model: r.model, reasons: r.reasons })), disclaimer: "Score based on capabilities documented in Media Gateway + estimated relative cost/latency; lip sync with input audio is not guaranteed by any provider." };
        }
        case "project_audio_check": {
            const api = requireCanvas();
            const project = currentDirectorProject();
            if (!project) throw new Error("There is no active project in the Director.");
            const nodes = api.getSnapshot().nodes;
            const issues = audioContinuityCheck(project, nodes, (model) => AUDIO_INPUT_MODEL_RE.test(String(model || "").toLowerCase()));
            const plan = buildAssemblyPlan(project, nodes);
            return { issues, blocking: issues.filter((i) => i.severity === "block").length, plan: { totalSeconds: Math.round(plan.totalSeconds * 10) / 10, tracks: Object.values(plan.placements).reduce<Record<string, number>>((acc, p) => ({ ...acc, [p.track]: (acc[p.track] || 0) + 1 }), {}), shotStarts: plan.shotStarts, notes: plan.notes }, deliveryProfile: DELIVERY_PROFILES[project.deliveryProfile || DEFAULT_DELIVERY_PROFILE] };
        }
        case "project_impact": {
            const project = currentDirectorProject();
            if (!project) throw new Error("There is no active project in the Director.");
            return impactOfChange(project, { characterId: typeof args.characterId === "string" ? args.characterId : undefined, voice: args.voice === true, identity: args.identity === true, locationId: typeof args.locationId === "string" ? args.locationId : undefined, shotId: typeof args.shotId === "string" ? args.shotId : undefined, seconds: args.seconds === true });
        }
        case "qc_review_shot": {
            const api = requireCanvas();
            const nodeId = String(args.nodeId || "");
            const result = await runShotQc(nodeId, api);
            return { nodeId, pass: result.pass, summary: describeQc(result), identity: result.identity, charactersSeen: result.charactersSeen, charactersExpected: result.charactersExpected, wardrobe: result.wardrobe, location: result.location, style: result.style, framing: result.framing, notes: result.notes, threshold: 7, disclaimer: "Probabilistic visual evaluation (vision model): indicative, not an exact measurement." };
        }
        case "project_assemble": {
            const { assembleCurrentProject } = await import("@/lib/director/auto-assembly");
            const state = useDirectorStore.getState();
            const project = currentDirectorProject(state);
            if (!project) throw new Error("There is no active project in the Director.");
            const style = ["cut", "smooth", "cinematic"].includes(String(args.style || "")) ? (String(args.style) as "cut" | "smooth" | "cinematic") : project.editStyle;
            const nodes = requireCanvas().getSnapshot().nodes;
            const pending = project.shotOrder.filter((id) => {
                const node = nodes.find((n) => n.id === id);
                return !node?.metadata?.content || node.metadata.status === "loading";
            });
            // Videos missing: the style is saved and the watcher edits on its own when they finish
            if (pending.length) {
                state.updateProject(project.id, { ...(style ? { editStyle: style } : {}), status: project.status === "done" ? "generating" : project.status });
                return { ok: false, pending, style: style || "smooth", hint: `${pending.length} shot(s) in the plan don't have video yet. The style is saved and SIAMANG will review and assemble on its own when they finish: no need to call again.` };
            }
            state.updateProject(project.id, { continuityCheck: false, status: "generating", ...(style ? { editStyle: style } : {}) });
            void assembleCurrentProject();
            return { ok: true, style: style || "smooth", hint: "Assembly started (shot analysis + EDL + Timeline). The assembly report appears in the chat when it finishes." };
        }
        case "project_set_plan": {
            const api = requireCanvas();
            const state = useDirectorStore.getState();
            const project = currentDirectorProject(state);
            if (!project) throw new Error("There is no active project in the Director.");
            const known = new Set(api.getSnapshot().nodes.map((n) => n.id));
            const ids = (Array.isArray(args.shotNodeIds) ? args.shotNodeIds.map(String) : []).filter((id) => known.has(id));
            if (!ids.length) throw new Error("No valid shot id.");
            const title = String(args.title || project.name || "Proyecto").slice(0, 80);
            api.renameCanvas(title);
            layoutStoryboard(api, ids);
            state.updateProject(project.id, { name: title, shotOrder: ids, status: "generating" });
            return { ok: true, title, shots: ids.length, autoAssembly: "SIAMANG will assemble the Timeline automatically when the generations finish." };
        }
        case "timeline_send_nodes": {
            const api = requireCanvas();
            const ids = Array.isArray(args.nodeIds) ? args.nodeIds.map(String) : [];
            const sent = await api.sendNodesToTimeline(ids);
            const imported = (await withTimeline((t) => t.call("import-inbox", { projectId: typeof args.projectId === "string" ? args.projectId : undefined }))) as { projectId?: string; imported?: number };
            return { sent, projectId: imported?.projectId, imported: imported?.imported ?? 0 };
        }
        case "timeline_list_projects": {
            // no thumbnails (data URL): only useful data for the Director
            const list = (await withTimeline((t) => t.call("list-projects"))) as { projects?: Array<Record<string, unknown>>; activeProjectId?: string | null };
            return { activeProjectId: list?.activeProjectId ?? null, projects: (list?.projects || []).map(({ thumb: _thumb, ...rest }) => rest) };
        }
        case "timeline_review_frames": {
            const seconds = (Array.isArray(args.seconds) ? args.seconds : []).map(Number).filter((n) => Number.isFinite(n) && n >= 0).slice(0, 6);
            if (!seconds.length) throw new Error("timeline_review_frames without seconds");
            const rendered = (await withTimelineProject(typeof args.projectId === "string" ? args.projectId : undefined, (t) => t.call("render-frames", { times: seconds, maxSide: 768 }))) as {
                frames?: Array<{ seconds: number; width?: number; height?: number; dataUrl?: string; error?: string }>;
            };
            const frames = rendered?.frames || [];
            const ok = frames.filter((frame) => frame.dataUrl);
            if (!ok.length) return { ok: false, frames: frames.map(({ dataUrl: _d, ...rest }) => rest), hint: "No frame could be rendered." };
            const config = useConfigStore.getState().config;
            const model = resolveModelForCapability(config, undefined, "text");
            if (!model) return { ok: false, frames: frames.map(({ dataUrl: _d, ...rest }) => rest), hint: "No vision-capable text model is configured to review the frames." };
            const question = typeof args.question === "string" && args.question.trim() ? args.question.trim() : "Review these frames of the edit.";
            const content: AiTextMessage["content"] = [];
            ok.forEach((frame) => content.push({ type: "text", text: `Frame at ${frame.seconds.toFixed(2)} s (${frame.width}×${frame.height} px):` }, { type: "image_url", image_url: { url: frame.dataUrl! } }));
            content.push({ type: "text", text: `Question from the director: ${question}` });
            const messages: AiTextMessage[] = [
                {
                    role: "system",
                    content:
                        "You are a senior video editor and motion designer reviewing rendered frames of an edit (the program output, with effects, titles and layers). Answer the director's question first, then list concrete problems with where they are in the frame: text cut off or outside the title-safe area (5% margin), unreadable text (contrast/size), elements leaving the frame, unwanted borders or black bars, framing that cuts heads or the subject, colour or exposure jumps between frames, visible artefacts. For each problem suggest the fix in editor terms (position [x,y] in frame pixels, scale %, opacity, alignment, font size). Be concise and concrete. Reply in the language of the question.",
                },
                { role: "user", content },
            ];
            const review = await requestImageQuestion({ ...config, model, textModel: model }, messages, () => undefined);
            return { ok: true, model, frames: frames.map(({ dataUrl: _d, ...rest }) => rest), review: String(review || "").trim() };
        }
        case "timeline_create_project":
            return withTimeline((t) => t.call("create-project", { name: String(args.name || "New project") }));
        case "timeline_get_state":
            return withTimelineProject(typeof args.projectId === "string" ? args.projectId : undefined, (t) => t.call("get-timeline", { detail: args.detail === true }));
        case "timeline_delete_projects": {
            const projectIds = Array.isArray(args.projectIds) ? args.projectIds.map(String).filter(Boolean) : [];
            if (!projectIds.length) throw new Error("timeline_delete_projects without projectIds");
            return withTimeline((t) => t.call("delete-projects", { projectIds }));
        }
        case "timeline_edit": {
            const ops = Array.isArray(args.ops) ? args.ops : [];
            if (!ops.length) throw new Error("timeline_edit without operations");
            const project = currentDirectorProject(useDirectorStore.getState());
            const result = (await withTimelineProject(typeof args.projectId === "string" ? args.projectId : undefined, (t) => t.call("edit-timeline", { ops }))) as { timeline?: { projectId?: string } } & Record<string, unknown>;
            // Verification after editing: the editor's actual project is read (duration, overlapping voices, clips without a file…)
            let verification: { totalSeconds: number; videoClips: number; audioClips: number; issues: string[] } | undefined;
            const timelineProjectId = result?.timeline?.projectId;
            if (timelineProjectId) {
                const clips = await readTimelineClips(timelineProjectId).catch(() => null);
                if (clips) {
                    const check = checkTimeline(clips, { expectedShots: clips.filter((clip) => clip.kind === "video").length, targetSeconds: project?.targetSeconds, voiceInVideo: project?.voiceInVideo || [] });
                    verification = { totalSeconds: check.totalSeconds, videoClips: check.videoClips, audioClips: check.audioClips, issues: check.issues };
                }
            }
            return { ...result, verification };
        }
        case "timeline_open_project":
            return withTimeline((t) => t.call("open-project", { projectId: String(args.projectId || "") }));
        case "timeline_open":
            window.dispatchEvent(new CustomEvent("utopia:navigate", { detail: typeof args.projectId === "string" && args.projectId ? `${TIMELINE_PATH}?project=${encodeURIComponent(args.projectId)}` : TIMELINE_PATH }));
            return { ok: true, hint: "Assembler open. The canvas stays closed until the user returns to it." };
        default:
            throw new Error("Herramienta desconocida: " + name);
    }
}
