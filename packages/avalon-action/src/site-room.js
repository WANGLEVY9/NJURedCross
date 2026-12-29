// Only injected into the network-enabled website build.
import { roomInterface } from '../../../public/app/games/room-panel.js';

export function createAvalonRoom(hooks) {
  return roomInterface('avalon', hooks);
}
