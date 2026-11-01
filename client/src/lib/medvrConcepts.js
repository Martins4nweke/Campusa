// The list of 3D views the lab can open (the same packs the lab loads), as the short list "Make 3D-ready" sends to Claude.
import { strokeShoulderPack } from "../medvr/packs/strokeShoulderPack";
import { anatomyAtlasPack } from "../medvr/packs/anatomyAtlasPack";
import { kinesiologyPack } from "../medvr/packs/kinesiologyPack";

export const conceptBrief = () =>
  [strokeShoulderPack, anatomyAtlasPack, kinesiologyPack].flatMap((p) => p.concepts).map((c) => ({ id: c.id, title: c.title, words: (c.triggers || []).slice(0, 8) }));
