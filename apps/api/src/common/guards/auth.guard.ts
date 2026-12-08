import { Injectable } from '@nestjs/common';
import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { AuthGuard as PassportAuthGuard } from '@nestjs/passport';

export class LocalAuthGuard extends PassportAuthGuard('local') {}

@Module({
  imports: [PassportModule],
  providers: [LocalAuthGuard],
  exports: [LocalAuthGuard],
})
export class AuthGuardModule {}
