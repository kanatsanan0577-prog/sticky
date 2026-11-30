import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../prisma/generated/client-pg";

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    const connectionString = process.env.DATABASE_URL;
    super(connectionString ? { adapter: new PrismaPg({ connectionString }) } : {});
  }

  async onModuleDestroy() {
    await this.$disconnect().catch((error) => {
      console.warn("Prisma disconnect warning", error);
    });
  }
}
