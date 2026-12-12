import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ErrorCode } from '../constants/error-code.constant';

type ExceptionResponse = {
  code?: ErrorCode | string;
  error?: string;
  message?: string | string[];
  statusCode?: number;
  details?: Record<string, unknown>;
};

type ExposedClientError = Error & { status: number };

const isExposedClientError = (
  exception: unknown,
): exception is ExposedClientError => {
  if (!(exception instanceof Error)) {
    return false;
  }

  const { expose, status } = exception as Error & {
    expose?: unknown;
    status?: unknown;
  };

  return (
    expose === true &&
    typeof status === 'number' &&
    status >= 400 &&
    status < 500
  );
};

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const ctx = host.switchToHttp();

    const response = ctx.getResponse();

    if (response.headersSent) {
      return;
    }

    const httpStatus = this.resolveHttpStatus(exception);

    let message: string | string[] = 'Internal Server Error';
    let code: ErrorCode | string = this.getDefaultErrorCode(httpStatus);
    let details: Record<string, unknown> | undefined;

    if (exception instanceof HttpException) {
      const exceptionResponse = exception.getResponse();

      message =
        typeof exceptionResponse === 'object'
          ? (exceptionResponse as ExceptionResponse).message || message
          : exceptionResponse;

      if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        code = (exceptionResponse as ExceptionResponse).code || code;
        details = (exceptionResponse as ExceptionResponse).details;
      }
    } else if (isExposedClientError(exception)) {
      message = exception.message;
    } else if (exception instanceof Error) {
      code = ErrorCode.INTERNAL_ERROR;
    }

    const request = ctx.getRequest<{ route?: { path?: string } }>();
    const path = httpAdapter.getRequestUrl(request);

    if (httpStatus >= 500) {
      const route = request.route?.path ?? 'unmatched route';
      this.logger.error(
        `${httpAdapter.getRequestMethod(request)} ${route} failed with ${httpStatus}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const responseBody = {
      statusCode: httpStatus,
      code,
      message,
      ...(details ? { details } : {}),
      path,
      timestamp: new Date().toISOString(),
    };

    httpAdapter.reply(ctx.getResponse(), responseBody, httpStatus);
  }

  private resolveHttpStatus(exception: unknown): number {
    if (exception instanceof HttpException) {
      return exception.getStatus();
    }

    return isExposedClientError(exception)
      ? exception.status
      : HttpStatus.INTERNAL_SERVER_ERROR;
  }

  private getDefaultErrorCode(statusCode: number): ErrorCode | string {
    const statusCodeMap: Record<number, ErrorCode> = {
      [HttpStatus.BAD_REQUEST]: ErrorCode.BAD_REQUEST,
      [HttpStatus.UNAUTHORIZED]: ErrorCode.UNAUTHORIZED,
      [HttpStatus.FORBIDDEN]: ErrorCode.FORBIDDEN,
      [HttpStatus.NOT_FOUND]: ErrorCode.NOT_FOUND,
      [HttpStatus.CONFLICT]: ErrorCode.CONFLICT,
      [HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.RATE_LIMIT_EXCEEDED,
      [HttpStatus.INTERNAL_SERVER_ERROR]: ErrorCode.INTERNAL_ERROR,
    };

    return (
      statusCodeMap[statusCode] ||
      HttpStatus[statusCode] ||
      ErrorCode.INTERNAL_ERROR
    );
  }
}
