// The one function a host app calls to put Ossevia in a live lecture room.
// Framework-agnostic: in React call it from useEffect and return the cleanup.
//
//   useEffect(() => mountInLiveRoom(ref.current!, { room, role, userId, pack, registry }), [room, pack]);

import type { Room } from 'livekit-client';
import { validatePack } from '../core/conceptPack';
import { LecturerSync, StudentSync } from '../core/sync';
import { fromLecturerOnly, liveKitTransport } from '../core/transports/livekit';
import type { ConceptPack, ViewState } from '../core/types';
import { MedVRViewer, type ProceduralRegistry } from '../core/viewer';

export interface MountOptions {
  room: Room;
  role: 'lecturer' | 'student';
  userId: string;
  pack: ConceptPack;
  registry?: ProceduralRegistry;
  /** Turn stored GLB paths into signed URLs (e.g. Supabase storage). */
  resolveUrl?: (url: string) => string | Promise<string>;
  /** Called with the state the screen is showing, e.g. to render captions or the evidence drawer. */
  onState?: (s: ViewState) => void;
  /** Student only: called when following/exploring changes. */
  onFollowChange?: (following: boolean) => void;
  /** Student only: the lecturer closed the 3D lab. */
  onLecturerClosed?: () => void;
}

export interface MountedMedVR {
  viewer: MedVRViewer;
  /** Lecturer: show a concept by id. */
  showConcept: (conceptId: string) => Promise<void>;
  /** Student: rejoin the lecturer's view. */
  follow: () => void;
  /** Cleanup (also returned as the function itself for useEffect). */
  (): void;
}

export function mountInLiveRoom(container: HTMLElement, opts: MountOptions): MountedMedVR {
  const issues = validatePack(opts.pack);
  if (issues.length) throw new Error(`Ossevia pack "${opts.pack.id}" is invalid: ${issues[0].path} ${issues[0].message}`);
  const byId = new Map(opts.pack.concepts.map((c) => [c.id, c]));
  const viewer = new MedVRViewer(container, { registry: opts.registry, resolveUrl: opts.resolveUrl });
  const transport = liveKitTransport(opts.room, opts.role === 'student' ? { acceptFrom: fromLecturerOnly } : {});
  const cleanups: Array<() => void> = [];
  let showConcept: MountedMedVR['showConcept'] = async () => undefined;
  let follow = () => undefined as void;

  if (opts.role === 'lecturer') {
    const sync = new LecturerSync(transport, opts.userId);
    cleanups.push(
      viewer.onChange((s) => {
        sync.publish(s);
        opts.onState?.(s);
      }),
      () => {
        sync.close();
        sync.dispose();
      },
    );
    showConcept = async (id) => {
      const c = byId.get(id);
      if (!c) return;
      await viewer.setState(
        {
          conceptId: c.id,
          layers: { anatomy: true, physiology: false, biochemistry: false, medicine: false, physiotherapy: false },
          opacity: 1,
          playing: false,
          camera: c.camera ?? { position: [0.6, 0.3, 0.9], target: [0, 0, 0] },
        },
        { concept: c },
      );
    };
    void showConcept(opts.pack.concepts[0].id);
  } else {
    const sync = new StudentSync(transport, opts.userId, (s) => {
      const c = byId.get(s.conceptId);
      if (c) void viewer.setState(s, { remote: true, concept: c }).then(() => opts.onState?.(s));
    }, opts.onLecturerClosed);
    cleanups.push(
      viewer.onChange(() => {
        if (sync.following) {
          sync.explore();
          opts.onFollowChange?.(false);
        }
      }),
      () => sync.dispose(),
    );
    follow = () => {
      sync.follow();
      opts.onFollowChange?.(true);
    };
  }

  const dispose = (() => {
    cleanups.forEach((f) => f());
    viewer.dispose();
  }) as MountedMedVR;
  dispose.viewer = viewer;
  dispose.showConcept = (id) => showConcept(id);
  dispose.follow = () => follow();
  return dispose;
}
