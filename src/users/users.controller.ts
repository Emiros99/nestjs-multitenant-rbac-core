import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { CreateUserDto } from './dto/create-user.dto';
import { UserEntity } from './entities/user.entity';
import { UsersService } from './users.service';

/**
 * User administration endpoints, scoped to a tenant via the URL.
 *
 * The `:tenantId` segment is authorized by the global `TenantAccessGuard`
 * (a non-superadmin may only address their own tenant), and the service filters
 * every query by that tenant id. The tenant is therefore never taken from the
 * request body — it is always the trusted path parameter.
 *
 * Authorization:
 * - List / create / delete: `TENANT_ADMIN` (or `SUPERADMIN`, which bypasses all
 *   role checks).
 * - Read single: any authenticated member of the tenant.
 */
@ApiTags('users')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid or revoked access token.' })
@ApiForbiddenResponse({
  description: 'Caller may not access this tenant or lacks the required role.',
})
@ApiParam({ name: 'tenantId', description: 'Unique identifier of the tenant.', format: 'uuid' })
@Controller('tenants/:tenantId/users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(Role.TENANT_ADMIN)
  @ApiOperation({ summary: 'List all users in the tenant (tenant admin only).' })
  @ApiOkResponse({
    description: 'The list of users in the tenant.',
    type: UserEntity,
    isArray: true,
  })
  findAll(@Param('tenantId', ParseUUIDPipe) tenantId: string): Promise<UserEntity[]> {
    return this.usersService.findAll(tenantId);
  }

  @Post()
  @Roles(Role.TENANT_ADMIN)
  @ApiOperation({ summary: 'Create a user in the tenant (tenant admin only).' })
  @ApiCreatedResponse({ description: 'The user was created.', type: UserEntity })
  @ApiConflictResponse({ description: 'A user with the given email already exists.' })
  create(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() dto: CreateUserDto,
  ): Promise<UserEntity> {
    return this.usersService.create(tenantId, dto);
  }

  @Get(':userId')
  @ApiOperation({ summary: 'Fetch a single user in the tenant by id.' })
  @ApiParam({ name: 'userId', description: 'Unique identifier of the user.', format: 'uuid' })
  @ApiOkResponse({ description: 'The requested user.', type: UserEntity })
  @ApiNotFoundResponse({ description: 'No such user exists in this tenant.' })
  findOne(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<UserEntity> {
    return this.usersService.findOne(tenantId, userId);
  }

  @Delete(':userId')
  @Roles(Role.TENANT_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a user from the tenant (tenant admin only).' })
  @ApiParam({ name: 'userId', description: 'Unique identifier of the user.', format: 'uuid' })
  @ApiNoContentResponse({ description: 'The user was deleted.' })
  @ApiNotFoundResponse({ description: 'No such user exists in this tenant.' })
  remove(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<void> {
    return this.usersService.remove(tenantId, userId);
  }
}
