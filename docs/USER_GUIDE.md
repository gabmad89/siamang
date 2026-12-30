# User guide

A plain-English tour of what SIAMANG can do and how to use it. No coding needed.

## What is SIAMANG?

SIAMANG is a creative studio that runs in your browser (or as a desktop app). You use it to **create images, videos, and voices with AI** and put them together into a finished video. Everything happens on a big whiteboard called the **canvas**.

SIAMANG doesn't include any AI itself: you connect the AI services you already pay for (for example an OpenAI-compatible API, Google Gemini, a media gateway, or Fish Audio for voices) by pasting your own API key once.

## What can I do with it?

| I want to… | Where | How |
|---|---|---|
| Create an image from a description | Canvas | Add an **image node**, type what you want, press **Generate**. |
| Edit a photo | Canvas | Drop the photo on the canvas, select it, describe the change (or paint a mask over the area to change). |
| Make an image bigger or sharper | Canvas | Select the image → **Upscale** (2K, 4K, or 8K where the model supports it). |
| Remove a background or split an image into layers | Canvas | Select the image → **Remove background** / **Layers**. |
| Turn an image into a video | Canvas | Connect an image to a **video node** (it becomes the first frame), describe the motion, press **Generate**. |
| Keep the same character in every shot | Canvas | Connect the character’s photo to each image/video node as a **reference**. |
| Make a character talk with lip sync | Canvas | Create a **voice** (audio node), connect it and the character image to a video node that supports lip sync. |
| Generate a voice-over or dialogue | Canvas | Add an **audio node**, pick a voice, type the text. You can also clone a voice from a sample (Fish Audio). |
| Get a full video from one idea | Director | Click **Director**, describe your idea (“a 30-second ad for a coffee shop”). It plans the shots, generates them, checks them, and edits them together. |
| Find good camera and lighting prompts | Prompt Library | Browse 70+ cinematography presets (shot sizes, camera moves, lighting) and click **Use in canvas**. |
| Make a talking-avatar (UGC) clip | UGC Avatar | Upload photos of the presenter, write the script, choose a voice, generate. |
| Copy the movement of a reference video | Motion | Upload a photo and a reference video; the person in the photo copies the gestures. |
| Edit clips together and export an MP4 | Timeline | Send clips from the canvas (**Add to edit**), reorder and trim them, then **Export MP4**. |
| Keep my files organized | My Assets | All generated images, videos, and audio in one place. |

## Getting started in 5 steps

1. **Open SIAMANG.** Run it locally (`npm run dev`, then open <http://localhost:3000>), use the desktop app, or open your hosted copy.
2. **Connect an AI provider.** Click the **Settings** icon (top right) → add a provider → paste its **base URL** and **API key** → fetch or add its models.
3. **Choose default models.** In Settings, pick your default image, video, text (for the Director), and audio models.
4. **Create a canvas.** Go to **My Canvas** → **New canvas**.
5. **Generate.** Add a node, type a prompt, press **Generate**. Connect nodes to pass images, characters, and voices from one step to the next.

## Tips

- **Hover the ⓘ next to a model** to see what it supports (sizes, durations, references, lip sync) and its approximate price.
- **Mention nodes in prompts** (“use Image 1 as the first frame”) to tell the model exactly which reference to use.
- **Use the Director for long projects.** It remembers characters, locations, and voices, so every shot stays consistent.
- **On your phone:** open the hosted version and add it to your home screen (iPhone: Share → *Add to Home Screen*; Android: *Install app*).
- **Back up your work.** Your canvases live in your browser. Use **Settings → Export settings** and export canvases you care about.

## Privacy

Your API keys and projects stay in your browser (or the desktop app) on your computer. SIAMANG sends requests only to the providers you add. See [SECURITY.md](../SECURITY.md) for details.

## Need more detail?

- [Providers and request scripts](PROVIDERS.md) — connect any AI service
- [Director agent](DIRECTOR.md) — how the automatic production works
- [Deployment](DEPLOYMENT.md) — run it on your computer, a server, or as a desktop app
