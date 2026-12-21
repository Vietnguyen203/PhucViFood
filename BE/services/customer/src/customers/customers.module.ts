import { Module } from '@nestjs/common';
import { OrderingClient } from '../clients/ordering.client';
import { SegmentSettingsService } from '../settings/segment-settings.service';
import { AdminCustomersController, SettingsController } from './customers.controller';
import { CustomersService } from './customers.service';
import { ExportLogsService, ExportService } from './export.service';

@Module({
  controllers: [AdminCustomersController, SettingsController],
  providers: [CustomersService, ExportService, ExportLogsService, SegmentSettingsService, OrderingClient],
  exports: [CustomersService],
})
export class CustomersModule {}
