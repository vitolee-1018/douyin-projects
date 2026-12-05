import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { FastifyAdapter } from '@nestjs/platform-fastify';

const ALLOWED_ORIGIN_RE =
  /^https?:\/\/(localhost|127\.0\.0\.1|([a-z0-9-]+\.)*(douyin\.com|bytedance\.com|snssdk\.com|toutiao\.com|amemv\.com))(:\d+)?$/i;

async function bootstrap() {
  const app = await NestFactory.create(AppModule, new FastifyAdapter({
    bodyLimit: 256 * 1024,
  }));
  app.enableCors({
    origin: (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
      // 小程序原生请求 / 服务端调用无 Origin 头；DEV 或命中抖音/本地白名单允许放行
      if (!origin || process.env.APP_ENV === 'DEV' || ALLOWED_ORIGIN_RE.test(origin)) {
        cb(null, true);
        return;
      }
      cb(null, false);
    },
    credentials: true,
  });
  app.enableShutdownHooks();
  const port = process.env.NJS_SERVER_PORT || '3000';
  await app.listen(port, '0.0.0.0');
  console.log(`Server running on port ${port}`);
}
void bootstrap();
