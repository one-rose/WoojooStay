import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { BizVerifier, ChecksumBizVerifier, NtsBizVerifier } from './biz-verifier.js';
import { BuildingController } from './building.controller.js';
import { BuildingService } from './building.service.js';
import { BuildingSource, PublicBuildingSource } from './building.source.js';
import { MembersService } from './members.service.js';
import { PeopleController } from './people.controller.js';
import { PeopleService } from './people.service.js';
import { PropertiesController } from './properties.controller.js';
import { PropertiesService } from './properties.service.js';

@Module({
  controllers: [PropertiesController, PeopleController, BuildingController],
  providers: [
    PropertiesService,
    MembersService,
    PeopleService,
    BuildingService,
    { provide: BuildingSource, useClass: PublicBuildingSource },
    {
      provide: BizVerifier,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const key = config.get('NTS_SERVICE_KEY', { infer: true });
        return key ? new NtsBizVerifier(key) : new ChecksumBizVerifier();
      },
    },
  ],
})
export class PropertiesModule {}
