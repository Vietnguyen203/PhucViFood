import { Module } from '@nestjs/common';
import { OrderingClient } from '../clients/ordering.client';
import { StockAdminController } from './stock.controller';
import { OrphanReservationsService } from './orphan-reservations.service';
import { StockConsumer } from './stock.consumer';
import { MovementsService, StockService } from './stock.service';

@Module({
  controllers: [StockAdminController],
  providers: [StockService, MovementsService, StockConsumer, OrderingClient, OrphanReservationsService],
  exports: [StockService, OrphanReservationsService],
})
export class StockModule {}
