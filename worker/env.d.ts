import type { Env as Bindings } from './index';
declare global {
  namespace Cloudflare {
    interface Env extends Bindings {}
  }
}
