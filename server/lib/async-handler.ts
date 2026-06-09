import { Request, Response, NextFunction, RequestHandler } from "express";

type TypedRequest = Request<Record<string, string>>;
type AsyncRouteHandler = (req: TypedRequest, res: Response, next: NextFunction) => Promise<any> | any;

export function asyncHandler(handler: AsyncRouteHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req as unknown as TypedRequest, res, next)).catch((error) => {
      next(error);
    });
  };
}
