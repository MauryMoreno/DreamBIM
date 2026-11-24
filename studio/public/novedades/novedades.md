## Recent changes

### 2026-11-17

- The section box handles now keep their size in orthographic views, so cutting a plan on screen is no longer a game of hide-and-seek.
- Edge lines are pulled forward in the shader, which finally fixed the flicker I was chasing: the old offset was being ignored by the log depth buffer. The clip range now follows the orbit distance too, so distant geometry does not pop through.
- A piece of bad geometry is skipped and reported instead of aborting the whole model. Malformed nodes and references arrive as load warnings: I would rather show you 95% of the building than nothing.
- Colour overrides now follow the section box and the level plan, and Fit view ignores the geometry you hid by class, so it frames what you can actually see.
- Reading files got faster: `attributesOf` shares one prefix index and the catalogs skip classified elements. Packed meshes stopped raising a false schema warning on every load.
- In the Assistant's payloads: an instance that selects another variant keeps its own attributes, a payload that writes the model root no longer hides the model, and payloads are identified by the location they resolve to.
- The web demo now shows a proper preview card when its link is shared, and on phone-sized screens it says it needs a bigger screen instead of pretending otherwise. (This page, on the other hand, works on your phone.)

## What I'm thinking about next

- Importing IFC directly. Home already advertises it as "Coming soon", and it is the biggest missing door between the rest of the industry and this format. The first version would probably stay within the elements the app can actually model.
- A 4D schedule that behaves like a planning tool: critical path, the usual dependency types, progress against a baseline, and an exchange with MS Project or Primavera P6. That is a lot of work; it would come in pieces.
- The viewer's look and feel: better shadows and colours, levels of detail for big federated models, and no hitching when the camera moves. It is the part I use every day, so it keeps pulling my attention.
- The Assistant in the web demo can already build levels, walls and floors; placing doors, windows and furniture from a library on request seems the natural next step.
- Saved report dashboards, a little like Perspective, stored as IFCx layers so a personal view can override the team's one.

None of these is a promise. The order will change as the daily work tells me what actually hurts.

## Known issues

<!-- replace with your own -->

- [open] On very dense federated models some edge lines still flicker while orbiting.
- [investigating] After certain Assistant edits the thumbnail in Recent can show the model before the edit.
- [fixed] Opening a model with packed meshes warned about the schema for no reason.
