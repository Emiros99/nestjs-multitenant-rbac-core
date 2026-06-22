import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { TenantEntity } from './entities/tenant.entity';
import { TenantsService } from './tenants.service';

/**
 * Tenant administration endpoints.
 *
 * Authentication is enforced globally via `JwtAuthGuard`. Authorization is
 * layered on top:
 * - Listing and creating tenants is restricted to `SUPERADMIN`.
 * - Reading a single tenant is available to any authenticated user, but the
 *   global `TenantAccessGuard` ensures a non-superadmin can only read their own
 *   tenant (the `:tenantId` path parameter must match their JWT `tenantId`).
 */
@ApiTags('tenants')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid or revoked access token.' })
@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get()
  @Roles(Role.SUPERADMIN)
  @ApiOperation({ summary: 'List all tenants (superadmin only).' })
  @ApiOkResponse({ description: 'The list of tenants.', type: TenantEntity, isArray: true })
  @ApiForbiddenResponse({ description: 'Caller is not a superadmin.' })
  findAll(): Promise<TenantEntity[]> {
    return this.tenantsService.findAll();
  }

  @Post()
  @Roles(Role.SUPERADMIN)
  @ApiOperation({ summary: 'Create a new tenant (superadmin only).' })
  @ApiCreatedResponse({ description: 'The tenant was created.', type: TenantEntity })
  @ApiForbiddenResponse({ description: 'Caller is not a superadmin.' })
  create(@Body() dto: CreateTenantDto): Promise<TenantEntity> {
    return this.tenantsService.create(dto);
  }

  @Get(':tenantId')
  @ApiOperation({ summary: 'Fetch a single tenant by id.' })
  @ApiParam({ name: 'tenantId', description: 'Unique identifier of the tenant.', format: 'uuid' })
  @ApiOkResponse({ description: 'The requested tenant.', type: TenantEntity })
  @ApiForbiddenResponse({ description: 'Caller may not access this tenant.' })
  @ApiNotFoundResponse({ description: 'No tenant exists with the given id.' })
  findOne(@Param('tenantId', ParseUUIDPipe) tenantId: string): Promise<TenantEntity> {
    return this.tenantsService.findOne(tenantId);
  }
}
