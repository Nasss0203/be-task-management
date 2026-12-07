import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AwsS3StorageService } from './aws-s3-storage.service';
import { STORAGE_TYPES } from './storage.types';

@Module({
  imports: [ConfigModule],

  providers: [
    AwsS3StorageService,
    {
      provide: STORAGE_TYPES.ObjectStorage,
      useExisting: AwsS3StorageService,
    },
  ],

  exports: [STORAGE_TYPES.ObjectStorage, AwsS3StorageService],
})
export class StorageInfrastructureModule {}
