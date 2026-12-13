import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import {
  AnthropicFloorPlanReader,
  FloorPlanReader,
  ManualFloorPlanReader,
  OpenAiFloorPlanReader,
} from './floor-plan-reader.js';
import { OpsController } from './ops.controller.js';
import { OpsService } from './ops.service.js';

@Module({
  controllers: [OpsController],
  providers: [
    OpsService,
    ManualFloorPlanReader,
    {
      provide: FloorPlanReader,
      inject: [ConfigService, ManualFloorPlanReader],
      useFactory: (config: ConfigService<Env, true>, manual: ManualFloorPlanReader) => {
        const model = config.get('FLOOR_PLAN_MODEL', { infer: true });
        const openai = config.get('OPENAI_API_KEY', { infer: true });
        if (openai) return new OpenAiFloorPlanReader(openai, model || 'gpt-6.3-astra', manual);
        const claude = config.get('ANTHROPIC_API_KEY', { infer: true });
        if (claude)
          return new AnthropicFloorPlanReader(claude, model || config.get('AI_MODEL', { infer: true }), manual);
        return manual;
      },
    },
  ],
})
export class OpsModule {}
