import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from './common/decorators/public.decorator';

/**
 * Root application controller.
 *
 * Exposes an unauthenticated liveness probe used by orchestrators
 * (Docker healthchecks, Kubernetes probes, load balancers) to determine
 * whether the process is up and able to serve requests.
 */
@ApiTags('health')
@Controller()
export class AppController {
  @Public()
  @Get('health')
  @ApiOperation({ summary: 'Liveness probe' })
  @ApiOkResponse({
    description: 'The service is up and running.',
    schema: {
      type: 'object',
      properties: { status: { type: 'string', example: 'ok' } },
    },
  })
  healthCheck(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
