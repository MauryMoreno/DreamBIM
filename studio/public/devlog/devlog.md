<!-- The pitch: everything above the --- line. Edit it freely; the page styles it by position, not by wording. -->

# A lighter, open way to work with BIM models

I have spent years building plugins for Revit, and I have seen how much a team gains when the tool fits the way it works. I have also worked with IFC, the open option the construction industry needs, and too often found it heavy. With IFC5 I finally saw a way through: it is so close to USD that a model can be a stack of layers. That is what Dream BIM is built on.

[Try the demo](/) [Source on GitHub](https://github.com/MauryMoreno/DreamBIM)

![Dream BIM with the Snowdon Towers sample open in the browser](/og.png)

## How I got here

1. **Revit plugins.** Years of add-ins taught me what BIM teams actually need day to day, and how much time the right tool saves.
2. **IFC.** The open format the industry shares, but big files, slow to open and hard to change without rewriting them.
3. **IFC5 (IFCx).** Plain JSON, organised like USD: files stack as layers and the top one wins. Open, light, and made for working together.

## What makes it different

- **Open format.** Everything is IFCx. No proprietary file, nothing locked in.
- **Layers, never rewrites.** Edits, materials, costs and the schedule each go in their own layer. The original model is never touched.
- **One place.** Modelling, materials, cost estimates and 4D scheduling share the same model.
- **Runs in the browser.** The demo opens a real project with no install and no account.

## One building, six files

The Snowdon Towers sample is split the way a real project is: one file per discipline. Dream BIM stacks them as layers and shows them as one building.

![Federated](/devlog/img/federated.png)
![Architecture](/devlog/img/architecture.png)
![Structure](/devlog/img/structure.png)
![Mechanical](/devlog/img/mechanical.png)
![Plumbing](/devlog/img/plumbing.png)
![Electrical](/devlog/img/electrical.png)

## About me

I'm a BIM developer based in Australia. Dream BIM started as my own project, and I want it to grow. If you work in construction or BIM software and this is the kind of thing your team needs, I would be glad to talk. I'm open to roles, collaborations and pilot projects.

[See my portfolio](https://maudigitalconstructor.com/) [GitHub](https://github.com/MauryMoreno)

<!-- Add LinkedIn or an email to the line above when you want: [LinkedIn](https://...) -->

---

# Dev log

What changed, what I am thinking about next and what I know is broken. Written by hand as I go.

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
