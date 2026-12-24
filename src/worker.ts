import { httpServerHandler } from 'cloudflare:node';
import { createApp } from './app';
import { withRequestPrisma } from './config/database';

const app = createApp();
app.listen(8080);

const nodeHandler = httpServerHandler({ port: 8080 });

const handler: ExportedHandler<Env> = {
  async fetch(request, env, ctx) {
    if (!nodeHandler.fetch) {
      return new Response('Worker handler not initialized', { status: 500 });
    }
    return withRequestPrisma(() =>
      Promise.resolve(
        nodeHandler.fetch!(
          request as Parameters<NonNullable<typeof nodeHandler.fetch>>[0],
          env,
          ctx,
        ),
      ),
    );
  },
};

export default handler;
