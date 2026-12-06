import Fastify from "fastify"

const fastify = Fastify({
  logger: true,
})

fastify.get("/", async (request, reply) => {
    return { message: "hello world" }
})

const start = async () => {
    try {
        const address = await fastify.listen({port: 3000})
        console.log(`Server is listening on ${address}`)
    } catch(err) {
        fastify.log.error(err)
        process.exit(1)
    }
}

start()