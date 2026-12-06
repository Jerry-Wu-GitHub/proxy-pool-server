FROM modelscope-registry.cn-beijing.cr.aliyuncs.com/modelscope-repo/python:3.12

WORKDIR /home/user/app

# 安装 Node.js
RUN curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && \
    apt-get install -y nodejs && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

COPY ./ /home/user/app

# 下载子模块
RUN git submodule update --init --recursive

# 安装前端依赖
WORKDIR /home/user/app/frontend
RUN npm ci

# 构建 Vue 前端，生成 /home/user/app/frontend/dist
RUN npm run build

# 安装 Python 后端依赖
WORKDIR /home/user/app/backend
RUN pip install -r "requirements.txt"

ENTRYPOINT ["python", "-u", "main.py"]