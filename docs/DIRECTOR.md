# The Director agent

The **Director** is an LLM agent that turns a creative brief (“a 30-second ad for a coffee brand”, “episode 3 of a vertical drama”) into a finished edit. It works directly on your canvas, so every step is visible and editable.

It uses your default **text model** (any OpenAI-compatible or Gemini model with tool calling) and the image, video, and audio models you have configured.

## Workflow

1. **Brief → plan.** The Director asks clarifying questions when needed, then writes a production plan: format, duration, tone, and scenes.
2. **Story bible.** Characters (identity, wardrobe, reference images), locations, and voices (voice ID, delivery instructions, pronunciation) are stored in a project “bible” so every shot stays consistent.
3. **Shot list.** Each shot gets a framing, action, camera move, dialogue, duration, and a model choice. `plan_pick_model` scores the available models against what the shot needs (references, duration, resolution, native lip sync, price).
4. **Generation on the canvas.** The Director creates and connects nodes: keyframes first, then video clips that use those keyframes as first frames, and voice lines generated with TTS.
5. **Quality control.** `qc_review_shot` checks generated frames against the bible (identity, wardrobe, continuity), and `qc_review_voice` transcribes voice lines to verify the exact text and duration.
6. **Assembly.** `project_assemble` builds an edit decision list and sends the clips, voices, and music to the timeline, where the result can be reviewed and exported.

## Tools

The agent acts only through explicit tools (defined in `src/lib/director/tools.ts`):

| Area | Tools |
|---|---|
| Canvas | `canvas_get_state`, `canvas_add_image_node`, `canvas_add_video_node`, `canvas_add_audio_node`, `canvas_add_text_node`, `canvas_update_node`, `canvas_connect_nodes`, `canvas_set_reference_role`, `canvas_generate`, `canvas_wait`, `canvas_arrange`, `canvas_delete_nodes`, `image_upscale` |
| Project | `project_set_plan`, `project_set_bible`, `project_set_shots`, `project_impact`, `project_audio_check`, `project_assemble` |
| Models | `models_list`, `plan_pick_model` |
| Audio | `audio_search_voices`, `audio_clone_voice`, `audio_design_voice`, `audio_save_designed_voice`, `audio_transcribe` |
| Quality control | `qc_review_shot`, `qc_review_voice` |
| Timeline | `timeline_list_projects`, `timeline_create_project`, `timeline_open`, `timeline_open_project`, `timeline_get_state`, `timeline_send_nodes`, `timeline_edit`, `timeline_review_frames`, `timeline_delete_projects` |

## Customizing

- **System prompt:** the default Director prompt lives in `src/stores/use-director-store.ts`. Users can edit it in the Director panel settings; the edited prompt is stored in the browser.
- **Model knowledge:** capability data used for model selection is in `src/lib/models/model-capabilities-data.ts` and `src/lib/models/native-lipsync.ts`.
- **Costs:** the Director panel shows the credits and approximate USD spent on a project (see `src/lib/models/pricing.ts`).

## Tips

- Use a strong tool-calling model for the Director; small models tend to skip quality-control steps.
- Put character reference photos on the canvas before starting and mention them in the brief.
- Keep dialogue lines short enough for the shot duration; the Director warns when a line will not fit.
