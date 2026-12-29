import { Module } from '@nestjs/common';
import { BookingImportService } from './booking-import.service.js';
import { LedgerController } from './ledger.controller.js';
import { LedgerService } from './ledger.service.js';

@Module({ controllers: [LedgerController], providers: [LedgerService, BookingImportService] })
export class LedgerModule {}
