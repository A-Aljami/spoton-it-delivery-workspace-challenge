import { Module, Global, OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';

export const DATABASE_POOL = 'DATABASE_POOL';

let pool: Pool;

@Global()
@Module({
  providers: [
    {
      provide: DATABASE_POOL,
      useFactory: async () => {
        pool = new Pool({
          host: process.env.DB_HOST ?? 'localhost',
          port: Number(process.env.DB_PORT ?? 5432),
          user: process.env.DB_USER ?? 'postgres',
          password: process.env.DB_PASSWORD ?? 'postgres',
          database: process.env.DB_NAME ?? 'spoton_challenge',
        });
        const client = await pool.connect();
        client.release();
        return pool;
      },
    },
  ],
  exports: [DATABASE_POOL],
})
export class DatabaseModule implements OnApplicationShutdown {
  async onApplicationShutdown() {
    await pool?.end();
  }
}
