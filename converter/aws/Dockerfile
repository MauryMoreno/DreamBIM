# Image of the IFC -> IFCX web service (both Lambda handlers). Build context: converter/
#   docker build --platform linux/amd64 -f aws/Dockerfile -t ifc2ifcx-lambda .
FROM public.ecr.aws/lambda/python:3.12

COPY aws/requirements.txt ${LAMBDA_TASK_ROOT}/requirements.txt
RUN pip install --no-cache-dir -r ${LAMBDA_TASK_ROOT}/requirements.txt

COPY ifc2ifcx ${LAMBDA_TASK_ROOT}/ifc2ifcx
COPY aws/handler.py ${LAMBDA_TASK_ROOT}/handler.py

# deploy/converter.yaml picks the handler of each function (handler.sign or handler.convert)
CMD ["handler.convert"]
