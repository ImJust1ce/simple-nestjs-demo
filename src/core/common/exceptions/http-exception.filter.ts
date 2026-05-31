import {
    ExceptionFilter,
    Catch,
    ArgumentsHost,
    HttpException,
    Logger,
  } from '@nestjs/common';
  import { FastifyReply } from 'fastify';
  
  @Catch(HttpException)
  export class HttpExceptionFilter implements ExceptionFilter {
    private readonly logger = new Logger(HttpExceptionFilter.name);
  
    catch(exception: HttpException, host: ArgumentsHost) {
      const ctx = host.switchToHttp();
      const response = ctx.getResponse<FastifyReply>();
      const request = ctx.getRequest();
      const status = exception.getStatus();
      const exceptionResponse = exception.getResponse();
  
      this.logger.error(
        `HTTP Exception: ${status} - ${JSON.stringify(exceptionResponse)}`,
      );
  
      response
        .status(status)
        .send({
          statusCode: status,
          timestamp: new Date().toISOString(),
          path: request.url,
          message: 
            typeof exceptionResponse === 'object' && 'message' in exceptionResponse
              ? exceptionResponse['message']
              : exception.message,
        });
    }
  }