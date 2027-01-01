import { Module } from '@nestjs/common';
import { VendorsController } from './vendors.controller.js';
import { VendorsScheduler } from './vendors.scheduler.js';
import { VendorsService } from './vendors.service.js';

@Module({ controllers: [VendorsController], providers: [VendorsService, VendorsScheduler], exports: [VendorsService] })
export class VendorsModule {}
